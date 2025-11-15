#!/usr/bin/env node

/**
 * Test script to demonstrate QueueCTL functionality
 */

const CLI = require('./src/cli');

async function runTests() {
  const cli = new CLI();

  console.log('\n🧪 QueueCTL CLI Test\n');

  // Test 1: Enqueue jobs
  console.log('--- Test 1: Enqueue Jobs ---');
  await cli.enqueue('{"command":"echo Job 1"}');
  await cli.enqueue('{"command":"echo Job 2"}');
  await cli.enqueue('{"command":"echo Job 3"}');

  // Test 2: Config
  console.log('\n--- Test 2: Get Configuration ---');
  await cli.configGet();

  // Test 3: List pending jobs
  console.log('\n--- Test 3: List Pending Jobs ---');
  await cli.list('pending');

  // Test 4: Status
  console.log('\n--- Test 4: Queue Status ---');
  await cli.status();

  // Test 5: Enqueue a failing job
  console.log('\n--- Test 5: Enqueue Failing Job ---');
  await cli.enqueue('{"id":"fail-job","command":"exit 1"}');

  console.log('\n✅ CLI tests completed!\n');
  process.exit(0);
}

runTests().catch(error => {
  console.error('❌ Test failed:', error.message);
  process.exit(1);
});
