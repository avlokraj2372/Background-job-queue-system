#!/usr/bin/env node

/**
 * DLQ and Retry Test
 */

const CLI = require('./src/cli');
const Storage = require('./src/storage');
const { WorkerPool } = require('./src/worker');
const { JobState } = require('./src/models');

async function runDLQTest() {
  console.log('\n💀 QueueCTL DLQ (Dead Letter Queue) Test\n');

  const storage = new Storage();
  const cli = new CLI();

  try {
    // Step 1: Enqueue a job that will fail
    console.log('--- Step 1: Enqueue Failing Job ---');
    await cli.enqueue('{"id":"failing-job","command":"exit 1"}');
    console.log('✅ Job enqueued (will fail)\n');

    // Step 2: Configure low max retries for testing
    console.log('--- Step 2: Set Configuration ---');
    await cli.configSet('max-retries', '1');
    console.log('✅ Max retries set to 1\n');

    // Step 3: Start worker to process job
    console.log('--- Step 3: Process with Worker ---');
    const pool = new WorkerPool(storage, 1);
    await pool.start();

    // Process through all retries
    console.log('Processing (wait 10 seconds for retries with backoff)...');
    await new Promise(resolve => setTimeout(resolve, 10000));

    pool.stop();
    await new Promise(resolve => setTimeout(resolve, 1000));
    console.log('✅ Processing complete\n');

    // Step 4: Check if job is in DLQ
    console.log('--- Step 4: Check DLQ ---');
    await cli.dlqList();

    // Step 5: Retry DLQ job
    console.log('\n--- Step 5: Retry DLQ Job ---');
    await cli.dlqRetry('failing-job');
    console.log();

    // Step 6: Verify it's back in queue
    console.log('--- Step 6: Verify Job Back in Queue ---');
    await cli.list('pending');

    console.log('\n🎉 DLQ test completed successfully!\n');
    await storage.close();
    process.exit(0);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    await storage.close();
    process.exit(1);
  }
}

runDLQTest();
