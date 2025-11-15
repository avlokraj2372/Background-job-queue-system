/**
 * Test Suite for QueueCTL
 */

const Storage = require('../src/storage');
const { Job, JobState, Config } = require('../src/models');
const { Worker, WorkerPool } = require('../src/worker');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Test database location (temporary)
const testDbDir = path.join(os.tmpdir(), 'queuectl-test');

describe('Job Model', () => {
  test('should create a job with default values', () => {
    const job = new Job({ command: 'echo test' });
    expect(job.command).toBe('echo test');
    expect(job.state).toBe(JobState.PENDING);
    expect(job.attempts).toBe(0);
    expect(job.max_retries).toBe(3);
  });

  test('should mark job as processing', () => {
    const job = new Job({ command: 'echo test' });
    job.markProcessing();
    expect(job.state).toBe(JobState.PROCESSING);
    expect(job.updated_at).toBeDefined();
  });

  test('should mark job as completed', () => {
    const job = new Job({ command: 'echo test' });
    job.markCompleted('output');
    expect(job.state).toBe(JobState.COMPLETED);
    expect(job.output).toBe('output');
    expect(job.exit_code).toBe(0);
  });

  test('should mark job as failed and increment attempts', () => {
    const job = new Job({ command: 'echo test' });
    job.markFailed('error message', 1);
    expect(job.state).toBe(JobState.FAILED);
    expect(job.attempts).toBe(1);
    expect(job.error).toBe('error message');
  });

  test('should check if job is retryable', () => {
    const job = new Job({ command: 'echo test', max_retries: 3 });
    job.markFailed('error', 1);
    expect(job.isRetryable()).toBe(true);

    job.attempts = 3;
    expect(job.isRetryable()).toBe(false);
  });

  test('should convert to and from object', () => {
    const job = Job.create('job-1', 'echo hello', 5);
    const obj = job.toObject();
    expect(obj.id).toBe('job-1');
    expect(obj.command).toBe('echo hello');
    expect(obj.max_retries).toBe(5);

    const restored = Job.fromObject(obj);
    expect(restored.id).toBe(job.id);
    expect(restored.command).toBe(job.command);
  });
});

describe('Config Model', () => {
  test('should create config with default values', () => {
    const config = new Config();
    expect(config.max_retries).toBe(3);
    expect(config.backoff_base).toBe(2.0);
    expect(config.worker_timeout).toBe(300);
  });

  test('should convert to and from object', () => {
    const config = new Config({ max_retries: 5, backoff_base: 3 });
    const obj = config.toObject();
    const restored = Config.fromObject(obj);
    expect(restored.max_retries).toBe(5);
    expect(restored.backoff_base).toBe(3);
  });
});

describe('Storage', () => {
  let storage;

  beforeAll(() => {
    if (!fs.existsSync(testDbDir)) {
      fs.mkdirSync(testDbDir, { recursive: true });
    }
    storage = new Storage(path.join(testDbDir, 'test.db'));
  });

  afterEach(async () => {
    await storage.clearAll();
  });

  afterAll(async () => {
    await storage.close();
    if (fs.existsSync(testDbDir)) {
      fs.rmSync(testDbDir, { recursive: true });
    }
  });

  test('should add and retrieve a job', async () => {
    const job = Job.create('job-1', 'echo test');
    await storage.addJob(job);

    const retrieved = await storage.getJob('job-1');
    expect(retrieved).not.toBeNull();
    expect(retrieved.command).toBe('echo test');
  });

  test('should update a job', async () => {
    const job = Job.create('job-1', 'echo test');
    await storage.addJob(job);

    job.markCompleted('output');
    await storage.updateJob(job);

    const retrieved = await storage.getJob('job-1');
    expect(retrieved.state).toBe(JobState.COMPLETED);
    expect(retrieved.output).toBe('output');
  });

  test('should get jobs by state', async () => {
    const job1 = Job.create('job-1', 'echo test1');
    const job2 = Job.create('job-2', 'echo test2');
    
    await storage.addJob(job1);
    await storage.addJob(job2);

    job2.markCompleted();
    await storage.updateJob(job2);

    const pending = await storage.getJobsByState(JobState.PENDING);
    const completed = await storage.getJobsByState(JobState.COMPLETED);

    expect(pending.length).toBe(1);
    expect(completed.length).toBe(1);
  });

  test('should move job to DLQ', async () => {
    const job = Job.create('job-1', 'echo test');
    await storage.addJob(job);

    await storage.moveToDLQ(job);

    const dlqJobs = await storage.getDLQJobs();
    const mainJobs = await storage.getAllJobs();

    expect(dlqJobs.length).toBe(1);
    expect(mainJobs.length).toBe(0);
  });

  test('should retry a DLQ job', async () => {
    const job = Job.create('job-1', 'echo test');
    job.markFailed('error', 1);
    job.attempts = 3; // Max retries reached

    await storage.addJobToDLQ(job);
    await storage.removeJob(job.id);

    const retried = await storage.retryDLQJob('job-1');

    expect(retried.state).toBe(JobState.PENDING);
    expect(retried.attempts).toBe(0);

    const dlqJobs = await storage.getDLQJobs();
    expect(dlqJobs.length).toBe(0);
  });

  test('should get configuration', async () => {
    const config = await storage.getConfig();
    expect(config.max_retries).toBe(3);
    expect(config.backoff_base).toBe(2.0);
  });

  test('should update configuration', async () => {
    await storage.updateConfigValue('max_retries', 5);
    const config = await storage.getConfig();
    expect(config.max_retries).toBe(5);
  });

  test('should get statistics', async () => {
    const job1 = Job.create('job-1', 'echo test1');
    const job2 = Job.create('job-2', 'echo test2');

    await storage.addJob(job1);
    await storage.addJob(job2);

    job2.markCompleted();
    await storage.updateJob(job2);

    const stats = await storage.getStats();
    expect(stats.total).toBe(2);
    expect(stats.pending).toBe(1);
    expect(stats.completed).toBe(1);
  });
});

describe('Worker', () => {
  let storage;

  beforeAll(() => {
    if (!fs.existsSync(testDbDir)) {
      fs.mkdirSync(testDbDir, { recursive: true });
    }
    storage = new Storage(path.join(testDbDir, 'test-worker.db'));
  });

  afterEach(async () => {
    await storage.clearAll();
  });

  afterAll(async () => {
    await storage.close();
  });

  test('should calculate exponential backoff correctly', () => {
    const worker = new Worker('test', storage, 2.0);
    expect(worker.calculateBackoff(0)).toBe(0);
    expect(worker.calculateBackoff(1)).toBe(2000); // 2^1 * 1000ms
    expect(worker.calculateBackoff(2)).toBe(4000); // 2^2 * 1000ms
    expect(worker.calculateBackoff(3)).toBe(8000); // 2^3 * 1000ms
  });

  test('should execute successful command', async () => {
    const worker = new Worker('test', storage, 2.0);
    const result = await worker.executeCommand('echo test');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('test');
  });

  test('should execute failed command', async () => {
    const worker = new Worker('test', storage, 2.0);
    const result = await worker.executeCommand('exit 1');
    expect(result.exitCode).toBe(1);
  });

  test('should process job successfully', async () => {
    const worker = new Worker('test', storage, 2.0);
    const job = Job.create('job-1', 'echo success');

    await storage.addJob(job);

    const result = await worker.processJob(job);
    expect(result).toBe(true);

    const updated = await storage.getJob('job-1');
    expect(updated.state).toBe(JobState.COMPLETED);
  });

  test('should process job with failure and retry', async () => {
    const worker = new Worker('test', storage, 2.0);
    const job = Job.create('job-1', 'exit 1');
    job.max_retries = 3;

    await storage.addJob(job);

    const result = await worker.processJob(job);
    expect(result).toBe(false);

    const updated = await storage.getJob('job-1');
    expect(updated.state).toBe(JobState.PENDING); // Should be retried
    expect(updated.attempts).toBe(1);
  });

  test('should move job to DLQ after max retries', async () => {
    const worker = new Worker('test', storage, 2.0);
    const job = Job.create('job-1', 'exit 1');
    job.max_retries = 1;

    await storage.addJob(job);

    // First attempt
    await worker.processJob(job);
    let updated = await storage.getJob('job-1');
    expect(updated.attempts).toBe(1);

    // Second attempt (should move to DLQ)
    const job2 = await storage.getJob('job-1');
    await worker.processJob(job2);

    const dlqJobs = await storage.getDLQJobs();
    expect(dlqJobs.length).toBe(1);

    const inDLQ = await storage.getJobFromDLQ('job-1');
    expect(inDLQ.state).toBe(JobState.DEAD);
  });
});

describe('Integration Tests', () => {
  let storage;

  beforeAll(() => {
    if (!fs.existsSync(testDbDir)) {
      fs.mkdirSync(testDbDir, { recursive: true });
    }
    storage = new Storage(path.join(testDbDir, 'test-integration.db'));
  });

  afterEach(async () => {
    await storage.clearAll();
  });

  afterAll(async () => {
    await storage.close();
  });

  test('should process multiple jobs sequentially', async () => {
    const worker = new Worker('test', storage, 2.0);

    const jobs = [
      Job.create('job-1', 'echo one'),
      Job.create('job-2', 'echo two'),
      Job.create('job-3', 'echo three'),
    ];

    for (const job of jobs) {
      await storage.addJob(job);
    }

    for (const job of jobs) {
      const j = await storage.getJob(job.id);
      await worker.processJob(j);
    }

    const completed = await storage.getJobsByState(JobState.COMPLETED);
    expect(completed.length).toBe(3);
  });

  test('complete job lifecycle', async () => {
    const worker = new Worker('test', storage, 2.0);

    // Create job
    const job = Job.create('job-1', 'exit 1');
    job.max_retries = 1;
    await storage.addJob(job);

    // First attempt - fails
    let current = await storage.getJob('job-1');
    await worker.processJob(current);

    // Job should be pending for retry
    current = await storage.getJob('job-1');
    expect(current.state).toBe(JobState.PENDING);

    // Second attempt with different command - succeeds
    current.command = 'echo success';
    await storage.updateJob(current);

    current = await storage.getJob('job-1');
    await worker.processJob(current);

    // Job should be completed
    const completed = await storage.getJob('job-1');
    expect(completed.state).toBe(JobState.COMPLETED);
  });
});
