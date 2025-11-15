#!/usr/bin/env node

/**
 * Manual Test Script for QueueCTL
 * Tests core flows without Jest dependency
 */

const path = require('path');
const os = require('os');
const fs = require('fs');
const Storage = require('../src/storage');
const { Job, JobState } = require('../src/models');
const { Worker } = require('../src/worker');

const testDir = path.join(os.tmpdir(), 'queuectl-manual-test');

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ${message}`);
    testsFailed++;
  } else {
    console.log(`✅ ${message}`);
    testsPassed++;
  }
}

async function runTests() {
  console.log('\n🧪 Running QueueCTL Manual Tests...\n');

  // Cleanup
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true });
  }
  fs.mkdirSync(testDir, { recursive: true });

  const storage = new Storage(path.join(testDir, 'test.db'));

  try {
    // TEST 1: Basic Job Creation
    console.log('\n--- Test 1: Basic Job Creation ---');
    const job1 = Job.create('test-1', 'echo hello', 3);
    assert(job1.id === 'test-1', 'Job ID matches');
    assert(job1.command === 'echo hello', 'Job command matches');
    assert(job1.state === JobState.PENDING, 'Job state is pending');
    assert(job1.attempts === 0, 'Job attempts is 0');
    assert(job1.max_retries === 3, 'Job max_retries is 3');

    // TEST 2: Add and Retrieve Job
    console.log('\n--- Test 2: Add and Retrieve Job ---');
    await storage.addJob(job1);
    const retrieved = await storage.getJob('test-1');
    assert(retrieved !== null, 'Job retrieved from storage');
    assert(retrieved.command === 'echo hello', 'Retrieved job command matches');

    // TEST 3: Update Job State
    console.log('\n--- Test 3: Update Job State ---');
    job1.markProcessing();
    await storage.updateJob(job1);
    const updated = await storage.getJob('test-1');
    assert(updated.state === JobState.PROCESSING, 'Job state updated to processing');

    // TEST 4: Job Completion
    console.log('\n--- Test 4: Job Completion ---');
    job1.markCompleted('Hello output');
    await storage.updateJob(job1);
    const completed = await storage.getJob('test-1');
    assert(completed.state === JobState.COMPLETED, 'Job state is completed');
    assert(completed.output === 'Hello output', 'Job output stored');
    assert(completed.exit_code === 0, 'Job exit code is 0');

    // TEST 5: Job Failure and Retry
    console.log('\n--- Test 5: Job Failure and Retry ---');
    const job2 = Job.create('test-2', 'exit 1', 3);
    await storage.addJob(job2);
    
    let job2Retrieved = await storage.getJob('test-2');
    job2Retrieved.markFailed('Command failed', 1);
    await storage.updateJob(job2Retrieved);
    
    job2Retrieved = await storage.getJob('test-2');
    assert(job2Retrieved.state === JobState.FAILED, 'Job state is failed');
    assert(job2Retrieved.attempts === 1, 'Job attempts incremented');
    assert(job2Retrieved.isRetryable(), 'Job is retryable');

    // TEST 6: Max Retries and DLQ
    console.log('\n--- Test 6: Max Retries and DLQ ---');
    const job3 = Job.create('test-3', 'exit 1', 2);
    await storage.addJob(job3);
    
    let job3Current = await storage.getJob('test-3');
    for (let i = 0; i < 3; i++) {
      job3Current.markFailed('Failed', 1);
      await storage.updateJob(job3Current);
      job3Current = await storage.getJob('test-3');
    }

    assert(!job3Current.isRetryable(), 'Job is not retryable after max attempts');
    
    await storage.moveToDLQ(job3Current);
    const dlqJobs = await storage.getDLQJobs();
    assert(dlqJobs.length > 0, 'Job moved to DLQ');
    
    const dlqJob = dlqJobs.find(j => j.id === 'test-3');
    assert(dlqJob.state === JobState.DEAD, 'DLQ job state is dead');

    // TEST 7: DLQ Retry
    console.log('\n--- Test 7: DLQ Retry ---');
    const retriedJob = await storage.retryDLQJob('test-3');
    assert(retriedJob.state === JobState.PENDING, 'Retried job state is pending');
    assert(retriedJob.attempts === 0, 'Retried job attempts reset to 0');
    
    const mainJobs = await storage.getAllJobs();
    const mainJob = mainJobs.find(j => j.id === 'test-3');
    assert(mainJob !== undefined, 'Retried job back in main queue');

    // TEST 8: Worker Command Execution
    console.log('\n--- Test 8: Worker Command Execution ---');
    const worker = new Worker('test-worker', storage, 2.0);
    
    const successResult = await worker.executeCommand('echo success');
    assert(successResult.exitCode === 0, 'Successful command returns exit code 0');
    assert(successResult.stdout.includes('success'), 'Successful command output captured');

    const failResult = await worker.executeCommand('exit 42');
    assert(failResult.exitCode === 42, 'Failed command returns correct exit code');

    // TEST 9: Exponential Backoff
    console.log('\n--- Test 9: Exponential Backoff ---');
    const backoff1 = worker.calculateBackoff(1);
    const backoff2 = worker.calculateBackoff(2);
    const backoff3 = worker.calculateBackoff(3);
    
    assert(backoff1 === 2000, 'Backoff calculation for attempt 1: 2^1 * 1000');
    assert(backoff2 === 4000, 'Backoff calculation for attempt 2: 2^2 * 1000');
    assert(backoff3 === 8000, 'Backoff calculation for attempt 3: 2^3 * 1000');

    // TEST 10: Worker Process Job
    console.log('\n--- Test 10: Worker Process Job ---');
    await storage.clearAll();
    
    const successJob = Job.create('test-success', 'echo test-output', 3);
    await storage.addJob(successJob);
    
    const job = await storage.getJob('test-success');
    const result = await worker.processJob(job);
    
    assert(result === true, 'Worker successfully processed successful job');
    
    const processedJob = await storage.getJob('test-success');
    assert(processedJob.state === JobState.COMPLETED, 'Processed job is completed');

    // TEST 11: Configuration Management
    console.log('\n--- Test 11: Configuration Management ---');
    const config = await storage.getConfig();
    assert(config.max_retries === 3, 'Default max_retries is 3');
    assert(config.backoff_base === 2.0, 'Default backoff_base is 2.0');

    await storage.updateConfigValue('max_retries', 5);
    const updatedConfig = await storage.getConfig();
    assert(updatedConfig.max_retries === 5, 'Configuration updated');

    // TEST 12: Job Statistics
    console.log('\n--- Test 12: Job Statistics ---');
    await storage.clearAll();
    
    const stats1 = await storage.getStats();
    assert(stats1.total === 0, 'Initial stats show 0 jobs');

    const statsJob1 = Job.create('stat-1', 'echo 1');
    const statsJob2 = Job.create('stat-2', 'echo 2');
    const statsJob3 = Job.create('stat-3', 'echo 3');

    await storage.addJob(statsJob1);
    await storage.addJob(statsJob2);
    await storage.addJob(statsJob3);

    statsJob2.markCompleted();
    await storage.updateJob(statsJob2);

    statsJob3.markFailed();
    await storage.updateJob(statsJob3);

    const stats2 = await storage.getStats();
    assert(stats2.total === 3, 'Total jobs = 3');
    assert(stats2.pending === 1, 'Pending jobs = 1');
    assert(stats2.completed === 1, 'Completed jobs = 1');
    assert(stats2.failed === 1, 'Failed jobs = 1');

    // TEST 13: Multiple Jobs Processing
    console.log('\n--- Test 13: Multiple Jobs Processing ---');
    await storage.clearAll();

    const jobs = [
      Job.create('multi-1', 'echo one'),
      Job.create('multi-2', 'echo two'),
      Job.create('multi-3', 'echo three'),
    ];

    for (const j of jobs) {
      await storage.addJob(j);
    }

    for (const j of jobs) {
      const job = await storage.getJob(j.id);
      await worker.processJob(job);
    }

    const allCompleted = await storage.getJobsByState(JobState.COMPLETED);
    assert(allCompleted.length === 3, 'All jobs completed successfully');

    // TEST 14: Persistence Across Instances
    console.log('\n--- Test 14: Persistence Across Instances ---');
    await storage.close();

    // Create new storage instance with same DB
    const storage2 = new Storage(path.join(testDir, 'test.db'));
    const persistedJobs = await storage2.getAllJobs();
    assert(persistedJobs.length === 3, 'Jobs persisted across storage instances');
    assert(persistedJobs.every(j => j.state === JobState.COMPLETED), 'Job states persisted');

    await storage2.close();

  } catch (error) {
    console.error('\n❌ Test error:', error);
    testsFailed++;
  } finally {
    // Cleanup
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true });
    }
  }

  // Summary
  console.log('\n' + '='.repeat(50));
  console.log(`\n📊 Test Results:`);
  console.log(`   ✅ Passed: ${testsPassed}`);
  console.log(`   ❌ Failed: ${testsFailed}`);
  console.log(`   📈 Total:  ${testsPassed + testsFailed}\n`);

  if (testsFailed === 0) {
    console.log('🎉 All tests passed!\n');
    process.exit(0);
  } else {
    console.log('⚠️  Some tests failed.\n');
    process.exit(1);
  }
}

runTests().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
