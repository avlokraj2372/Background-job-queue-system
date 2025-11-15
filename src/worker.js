/**
 * Worker Implementation for executing jobs
 */

const { exec } = require('child_process');
const { JobState } = require('./models');

class Worker {
  constructor(workerId, storage, backoffBase = 2.0) {
    this.workerId = workerId;
    this.storage = storage;
    this.backoffBase = backoffBase;
    this.running = false;
    this.currentJob = null;
    this.process = null;
  }

  calculateBackoff(attempts) {
    if (attempts === 0) return 0;
    return Math.pow(this.backoffBase, attempts) * 1000; // Convert to ms
  }

  executeCommand(command, timeout = 300000) {
    return new Promise((resolve) => {
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        if (this.process) {
          this.process.kill();
        }
      }, timeout);

      this.process = exec(command, (error, stdout, stderr) => {
        clearTimeout(timer);
        if (timedOut) {
          resolve({ exitCode: 124, stdout: '', stderr: 'Command timed out' });
        } else if (error) {
          resolve({ exitCode: error.code || 1, stdout, stderr: error.message });
        } else {
          resolve({ exitCode: 0, stdout, stderr });
        }
        this.process = null;
      });
    });
  }

  async processJob(job) {
    this.currentJob = job;

    try {
      // Mark as processing
      job.markProcessing();
      await this.storage.updateJob(job);

      // Execute command
      const config = await this.storage.getConfig();
      const { exitCode, stdout, stderr } = await this.executeCommand(
        job.command,
        config.worker_timeout * 1000
      );

      // Determine success/failure
      if (exitCode === 0) {
        job.markCompleted(stdout);
        await this.storage.updateJob(job);
        return true;
      } else {
        const errorMsg = stderr || `Command failed with exit code ${exitCode}`;
        job.markFailed(errorMsg, exitCode);
        await this.storage.updateJob(job);

        // Check if we should retry or move to DLQ
        if (job.isRetryable()) {
          // Calculate backoff and schedule retry
          const backoffDelay = this.calculateBackoff(job.attempts);
          if (backoffDelay > 0) {
            await new Promise(resolve => setTimeout(resolve, backoffDelay));
          }

          // Reset to pending for retry
          job.state = JobState.PENDING;
          job.updateTimestamp();
          await this.storage.updateJob(job);
        } else {
          // Move to DLQ
          await this.storage.moveToDLQ(job);
        }

        return false;
      }
    } finally {
      this.currentJob = null;
    }
  }

  async run(stopEvent) {
    this.running = true;

    while (this.running) {
      try {
        // Check stop event if provided
        if (stopEvent && stopEvent.stopped) {
          break;
        }

        // Get next pending job
        const pendingJobs = await this.storage.getPendingJobs(1);

        if (pendingJobs.length === 0) {
          // No jobs available, wait a bit
          await new Promise(resolve => setTimeout(resolve, 500));
          continue;
        }

        const job = pendingJobs[0];

        // Double-check job hasn't been picked up by another worker
        const updatedJob = await this.storage.getJob(job.id);
        if (updatedJob && updatedJob.state !== JobState.PENDING) {
          continue;
        }

        // Process the job
        await this.processJob(job);
      } catch (error) {
        console.error(`Worker ${this.workerId} error:`, error.message);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    this.running = false;
  }

  stop() {
    this.running = false;
    if (this.process) {
      this.process.kill();
    }
  }
}

class WorkerPool {
  constructor(storage, numWorkers = 1) {
    this.storage = storage;
    this.numWorkers = numWorkers;
    this.workers = [];
    this.threads = [];
    this.stopEvent = { stopped: false };
  }

  async start() {
    this.stopEvent.stopped = false;
    const config = await this.storage.getConfig();

    for (let i = 0; i < this.numWorkers; i++) {
      const worker = new Worker(
        `worker-${i}`,
        this.storage,
        config.backoff_base
      );
      this.workers.push(worker);

      // Start worker in background
      worker.run(this.stopEvent).catch(err => {
        console.error(`Worker ${worker.workerId} crashed:`, err);
      });
      this.threads.push(worker);
    }
  }

  stop() {
    this.stopEvent.stopped = true;
    this.workers.forEach(w => w.stop());
  }

  isRunning() {
    return this.workers.some(w => w.running);
  }

  getStatus() {
    return {
      total: this.workers.length,
      active: this.workers.filter(w => w.running).length,
      workers: this.workers.map(w => ({
        id: w.workerId,
        running: w.running,
        current_job: w.currentJob ? w.currentJob.id : null,
      })),
    };
  }
}

module.exports = {
  Worker,
  WorkerPool,
};
