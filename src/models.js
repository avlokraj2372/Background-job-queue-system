/**
 * Job Models and Data Structures
 */

const { v4: uuidv4 } = require('uuid');

const JobState = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  DEAD: 'dead',
};

class Job {
  constructor({
    id = uuidv4(),
    command = '',
    state = JobState.PENDING,
    attempts = 0,
    max_retries = 3,
    created_at = new Date().toISOString(),
    updated_at = new Date().toISOString(),
    output = null,
    error = null,
    exit_code = null,
  } = {}) {
    this.id = id;
    this.command = command;
    this.state = state;
    this.attempts = attempts;
    this.max_retries = max_retries;
    this.created_at = created_at;
    this.updated_at = updated_at;
    this.output = output;
    this.error = error;
    this.exit_code = exit_code;
  }

  static create(jobId, command, maxRetries = 3) {
    return new Job({
      id: jobId,
      command,
      max_retries: maxRetries,
    });
  }

  static fromObject(data) {
    return new Job(data);
  }

  toObject() {
    return {
      id: this.id,
      command: this.command,
      state: this.state,
      attempts: this.attempts,
      max_retries: this.max_retries,
      created_at: this.created_at,
      updated_at: this.updated_at,
      output: this.output,
      error: this.error,
      exit_code: this.exit_code,
    };
  }

  updateTimestamp() {
    this.updated_at = new Date().toISOString();
  }

  markProcessing() {
    this.state = JobState.PROCESSING;
    this.updateTimestamp();
  }

  markCompleted(output = '') {
    this.state = JobState.COMPLETED;
    this.output = output;
    this.exit_code = 0;
    this.updateTimestamp();
  }

  markFailed(error = '', exitCode = 1) {
    this.state = JobState.FAILED;
    this.error = error;
    this.exit_code = exitCode;
    this.attempts += 1;
    this.updateTimestamp();
  }

  markDead() {
    this.state = JobState.DEAD;
    this.updateTimestamp();
  }

  isRetryable() {
    return this.attempts < this.max_retries && this.state === JobState.FAILED;
  }

  canRetry() {
    return this.attempts < this.max_retries;
  }
}

class Config {
  constructor({
    max_retries = 3,
    backoff_base = 2.0,
    worker_timeout = 300,
  } = {}) {
    this.max_retries = max_retries;
    this.backoff_base = backoff_base;
    this.worker_timeout = worker_timeout;
  }

  toObject() {
    return {
      max_retries: this.max_retries,
      backoff_base: this.backoff_base,
      worker_timeout: this.worker_timeout,
    };
  }

  static fromObject(data) {
    return new Config(data);
  }
}

module.exports = {
  JobState,
  Job,
  Config,
};
