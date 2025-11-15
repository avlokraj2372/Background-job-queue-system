/**
 * CLI Command Handler
 */

const { v4: uuidv4 } = require('uuid');
const chalk = require('chalk');
const { table } = require('table');
const { Job, JobState } = require('./models');
const Storage = require('./storage');
const { WorkerPool } = require('./worker');

let globalWorkerPool = null;
let globalStorage = null;

// Track running worker processes for cleanup
const workerProcesses = [];

// Setup graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n' + chalk.yellow('Shutting down gracefully...'));
  if (globalWorkerPool) {
    globalWorkerPool.stop();
    // Give workers time to finish current jobs
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  if (globalStorage) {
    await globalStorage.close();
  }
  process.exit(0);
});

class CLI {
  constructor(storageDir = null) {
    this.storage = new Storage(storageDir);
    globalStorage = this.storage;
  }

  // ===== Job Commands =====

  async enqueue(jsonString) {
    try {
      const jobData = JSON.parse(jsonString);
      const jobId = jobData.id || uuidv4();
      const command = jobData.command;

      if (!command) {
        throw new Error('Command is required');
      }

      const maxRetries = jobData.max_retries || 3;
      const job = Job.create(jobId, command, maxRetries);

      await this.storage.addJob(job);
      console.log(chalk.green(`✓ Job enqueued successfully`));
      console.log(chalk.cyan(`  ID: ${job.id}`));
      console.log(chalk.cyan(`  Command: ${job.command}`));
      console.log(chalk.cyan(`  Max Retries: ${job.max_retries}`));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to enqueue job: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== Worker Commands =====

  async workerStart(count = 1) {
    try {
      count = Math.max(1, parseInt(count) || 1);
      
      if (globalWorkerPool && globalWorkerPool.isRunning()) {
        console.error(chalk.red('Workers are already running. Stop them first.'));
        process.exit(1);
      }

      globalWorkerPool = new WorkerPool(this.storage, count);
      await globalWorkerPool.start();

      console.log(chalk.green(`✓ Started ${count} worker(s)`));
      console.log(chalk.cyan(`  Workers started in background mode`));
      console.log(chalk.cyan(`  Press Ctrl+C to stop workers gracefully`));

      // Keep process alive
      await new Promise(resolve => {
        process.on('SIGINT', () => {
          globalWorkerPool.stop();
          setTimeout(resolve, 2000);
        });
      });
    } catch (error) {
      console.error(chalk.red(`✗ Failed to start workers: ${error.message}`));
      process.exit(1);
    }
  }

  async workerStop() {
    try {
      if (globalWorkerPool) {
        globalWorkerPool.stop();
        console.log(chalk.green('✓ Workers stopped gracefully'));
      } else {
        console.log(chalk.yellow('No workers running'));
      }
    } catch (error) {
      console.error(chalk.red(`✗ Failed to stop workers: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== Status Command =====

  async status() {
    try {
      const stats = await this.storage.getStats();

      const statusTable = [
        [chalk.bold('Status'), chalk.bold('Count')],
        [chalk.cyan('Total'), chalk.white(stats.total.toString())],
        [chalk.cyan('Pending'), chalk.yellow(stats.pending.toString())],
        [chalk.cyan('Processing'), chalk.blue(stats.processing.toString())],
        [chalk.cyan('Completed'), chalk.green(stats.completed.toString())],
        [chalk.cyan('Failed'), chalk.red(stats.failed.toString())],
        [chalk.cyan('Dead Letter Queue'), chalk.magenta(stats.dlq.toString())],
      ];

      console.log(chalk.bold('\n=== Queue Status ==='));
      console.log(table(statusTable, { border: {}, drawHorizontalLine: () => false }));

      if (globalWorkerPool && globalWorkerPool.isRunning()) {
        const workerStatus = globalWorkerPool.getStatus();
        console.log(chalk.bold('\n=== Active Workers ==='));
        console.log(chalk.cyan(`Active: ${workerStatus.active}/${workerStatus.total}`));

        const workerTable = [
          [chalk.bold('Worker ID'), chalk.bold('Status'), chalk.bold('Current Job')],
          ...workerStatus.workers.map(w => [
            chalk.cyan(w.id),
            w.running ? chalk.green('Running') : chalk.gray('Idle'),
            w.current_job ? chalk.blue(w.current_job) : chalk.gray('-'),
          ]),
        ];
        console.log(table(workerTable, { border: {}, drawHorizontalLine: () => false }));
      }
    } catch (error) {
      console.error(chalk.red(`✗ Failed to get status: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== List Command =====

  async list(state = null) {
    try {
      let jobs = [];

      if (state) {
        jobs = await this.storage.getJobsByState(state);
      } else {
        jobs = await this.storage.getAllJobs();
      }

      if (jobs.length === 0) {
        console.log(chalk.yellow(`No jobs found${state ? ` with state: ${state}` : ''}`));
        return;
      }

      const jobTable = [
        [
          chalk.bold('Job ID'),
          chalk.bold('Command'),
          chalk.bold('State'),
          chalk.bold('Attempts'),
          chalk.bold('Max Retries'),
        ],
        ...jobs.map(job => [
          chalk.cyan(job.id.substring(0, 8)),
          chalk.white(job.command.substring(0, 40)),
          this.getStateColor(job.state)(job.state),
          chalk.white(job.attempts.toString()),
          chalk.white(job.max_retries.toString()),
        ]),
      ];

      console.log(chalk.bold(`\n=== Jobs ${state ? `(${state})` : ''} ===`));
      console.log(table(jobTable, { border: {}, drawHorizontalLine: () => false }));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to list jobs: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== DLQ Commands =====

  async dlqList() {
    try {
      const jobs = await this.storage.getDLQJobs();

      if (jobs.length === 0) {
        console.log(chalk.green('✓ Dead Letter Queue is empty'));
        return;
      }

      const jobTable = [
        [
          chalk.bold('Job ID'),
          chalk.bold('Command'),
          chalk.bold('Attempts'),
          chalk.bold('Max Retries'),
          chalk.bold('Error'),
        ],
        ...jobs.map(job => [
          chalk.red(job.id.substring(0, 8)),
          chalk.white(job.command.substring(0, 30)),
          chalk.white(job.attempts.toString()),
          chalk.white(job.max_retries.toString()),
          chalk.yellow((job.error || 'Unknown').substring(0, 30)),
        ]),
      ];

      console.log(chalk.bold('\n=== Dead Letter Queue ==='));
      console.log(table(jobTable, { border: {}, drawHorizontalLine: () => false }));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to list DLQ: ${error.message}`));
      process.exit(1);
    }
  }

  async dlqRetry(jobId) {
    try {
      if (!jobId) {
        throw new Error('Job ID is required');
      }

      const job = await this.storage.retryDLQJob(jobId);
      console.log(chalk.green(`✓ Job moved back to pending queue`));
      console.log(chalk.cyan(`  Job ID: ${job.id}`));
      console.log(chalk.cyan(`  Command: ${job.command}`));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to retry DLQ job: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== Config Commands =====

  async configSet(key, value) {
    try {
      if (!key) throw new Error('Config key is required');

      // Map CLI keys to storage keys
      const keyMap = {
        'max-retries': 'max_retries',
        'backoff-base': 'backoff_base',
        'worker-timeout': 'worker_timeout',
      };

      const storageKey = keyMap[key] || key;
      const parsedValue = isNaN(value) ? value : parseFloat(value);

      await this.storage.updateConfigValue(storageKey, parsedValue);

      console.log(chalk.green(`✓ Configuration updated`));
      console.log(chalk.cyan(`  ${key}: ${parsedValue}`));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to update config: ${error.message}`));
      process.exit(1);
    }
  }

  async configGet() {
    try {
      const config = await this.storage.getConfig();

      const configTable = [
        [chalk.bold('Key'), chalk.bold('Value')],
        ['max-retries', chalk.white(config.max_retries.toString())],
        ['backoff-base', chalk.white(config.backoff_base.toString())],
        ['worker-timeout', chalk.white(config.worker_timeout.toString())],
      ];

      console.log(chalk.bold('\n=== Configuration ==='));
      console.log(table(configTable, { border: {}, drawHorizontalLine: () => false }));
    } catch (error) {
      console.error(chalk.red(`✗ Failed to get config: ${error.message}`));
      process.exit(1);
    }
  }

  // ===== Utility Methods =====

  getStateColor(state) {
    const colors = {
      [JobState.PENDING]: chalk.yellow,
      [JobState.PROCESSING]: chalk.blue,
      [JobState.COMPLETED]: chalk.green,
      [JobState.FAILED]: chalk.red,
      [JobState.DEAD]: chalk.magenta,
    };
    return colors[state] || chalk.white;
  }
}

module.exports = CLI;
