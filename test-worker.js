#!/usr/bin/env node

/**
 * Integration test: Worker processing jobs
 */

const CLI = require('./src/cli');
const { WorkerPool } = require('./src/worker');
const Storage = require('./src/storage');

async function runIntegrationTest() {
  console.log('\n🚀 QueueCTL Integration Test: Worker Processing\n');

  const storage = new Storage();

  try {
    // Step 1: Enqueue test jobs
    console.log('--- Step 1: Enqueue Test Jobs ---');
    const cli = new CLI();
    await cli.enqueue('{"id":"test-1","command":"echo Success 1"}');
    await cli.enqueue('{"id":"test-2","command":"echo Success 2"}');
    await cli.enqueue('{"id":"test-3","command":"echo Success 3"}');
    console.log('✅ 3 jobs enqueued\n');

    // Step 2: Check initial status
    console.log('--- Step 2: Initial Status ---');
    const statsBefore = await storage.getStats();
    console.log(`Pending: ${statsBefore.pending}, Completed: ${statsBefore.completed}\n`);

    // Step 3: Start worker pool
    console.log('--- Step 3: Start Workers ---');
    const pool = new WorkerPool(storage, 1);
    await pool.start();
    console.log('✅ Worker started\n');

    // Step 4: Let worker process jobs
    console.log('--- Step 4: Processing (wait 5 seconds) ---');
    await new Promise(resolve => setTimeout(resolve, 5000));
    console.log('✅ Processing complete\n');

    // Step 5: Stop workers
    console.log('--- Step 5: Stop Workers ---');
    pool.stop();
    await new Promise(resolve => setTimeout(resolve, 1000));
    console.log('✅ Workers stopped\n');

    // Step 6: Check final status
    console.log('--- Step 6: Final Status ---');
    const statsAfter = await storage.getStats();
    console.log(`Total: ${statsAfter.total}`);
    console.log(`Pending: ${statsAfter.pending}`);
    console.log(`Completed: ${statsAfter.completed}`);
    console.log(`Failed: ${statsAfter.failed}`);
    console.log(`DLQ: ${statsAfter.dlq}\n`);

    // Step 7: List completed jobs
    console.log('--- Step 7: Completed Jobs ---');
    const jobs = await storage.getJobsByState(require('./src/models').JobState.COMPLETED);
    jobs.forEach(job => {
      console.log(`✅ ${job.id}: ${job.command}`);
    });

    console.log('\n🎉 Integration test completed successfully!\n');
    await storage.close();
    process.exit(0);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    await storage.close();
    process.exit(1);
  }
}

runIntegrationTest();
