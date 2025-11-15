#!/usr/bin/env node

/**
 * QueueCTL Demo Script
 * Demonstrates all major features
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function runCommand(cmd, description) {
  console.log(`\n📌 ${description}`);
  console.log(`   $ ${cmd}`);
  console.log('   ' + '─'.repeat(60));
  try {
    const output = execSync(cmd, { encoding: 'utf8', stdio: 'inherit' });
    return output;
  } catch (error) {
    console.error(`Error: ${error.message}`);
  }
}

async function runDemo() {
  console.log('\n' + '═'.repeat(70));
  console.log('  QueueCTL - Demo Script');
  console.log('═'.repeat(70));

  // Check if dependencies are installed
  if (!fs.existsSync(path.join(__dirname, '../node_modules'))) {
    console.log('\n⚠️  Dependencies not installed. Running: npm install');
    execSync('npm install', { stdio: 'inherit' });
  }

  const cliCmd = 'node bin/queuectl.js';

  try {
    // Demo 1: Configuration
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 1: View and Configure System');
    console.log('▶'.repeat(35));
    
    runCommand(`${cliCmd} config get`, 'Get current configuration');

    // Demo 2: Enqueue Jobs
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 2: Enqueue Multiple Jobs');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} enqueue '{"command":"echo Job 1 - Echo test"}'`, 
      'Enqueue Job 1: Simple echo');
    
    runCommand(`${cliCmd} enqueue '{"command":"echo Job 2 - Another echo"}'`, 
      'Enqueue Job 2: Another job');
    
    runCommand(`${cliCmd} enqueue '{"command":"sleep 1 && echo Job 3 Complete"}'`, 
      'Enqueue Job 3: Job with delay');

    // Demo 3: List jobs before processing
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 3: View Pending Jobs');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} list pending`, 'List pending jobs');

    // Demo 4: Status before workers
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 4: Queue Status (Before Processing)');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} status`, 'Get queue status');

    // Demo 5: Process jobs (need to do this differently since it's blocking)
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 5: Process Jobs with Worker');
    console.log('▶'.repeat(35));

    console.log('\n📌 Starting 1 worker to process jobs (timeout: 10 seconds)');
    console.log('   This will automatically process enqueued jobs');
    
    try {
      execSync(`timeout 10 ${cliCmd} worker start 1 2>&1 || true`, { 
        stdio: 'inherit',
        shell: 'cmd.exe'
      });
    } catch (e) {
      // Timeout expected
    }

    await sleep(2000);

    // Demo 6: Status after processing
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 6: Queue Status (After Processing)');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} status`, 'Get queue status after processing');

    // Demo 7: List completed jobs
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 7: View Completed Jobs');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} list completed`, 'List completed jobs');

    // Demo 8: Enqueue a failing job
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 8: Handle Failed Jobs with Retry');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} config set max-retries 2`, 'Set max retries to 2');
    
    runCommand(`${cliCmd} enqueue '{"id":"failing-job","command":"exit 1"}'`, 
      'Enqueue job that will fail');

    console.log('\n📌 Starting worker to process failing job (timeout: 20 seconds)');
    console.log('   The job will fail and be retried with exponential backoff');

    try {
      execSync(`timeout 20 ${cliCmd} worker start 1 2>&1 || true`, {
        stdio: 'inherit',
        shell: 'cmd.exe'
      });
    } catch (e) {
      // Timeout expected
    }

    await sleep(2000);

    // Demo 9: Check DLQ
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 9: View Dead Letter Queue');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} dlq list`, 'View jobs in Dead Letter Queue');

    // Demo 10: Summary
    console.log('\n\n' + '▶'.repeat(35));
    console.log('DEMO 10: Final Summary');
    console.log('▶'.repeat(35));

    runCommand(`${cliCmd} status`, 'Get final queue status');

    // Demo completion
    console.log('\n\n' + '═'.repeat(70));
    console.log('✅ Demo Complete!');
    console.log('═'.repeat(70));
    console.log('\n📖 Next Steps:');
    console.log('   1. Run manual tests: node tests/manual-test.js');
    console.log('   2. Read README.md for detailed documentation');
    console.log('   3. Check ARCHITECTURE.md for system design');
    console.log('\n💡 Try these commands:');
    console.log('   queuectl enqueue \'{"command":"your command here"}\'');
    console.log('   queuectl worker start --count 3');
    console.log('   queuectl list failed');
    console.log('   queuectl dlq retry <job-id>');
    console.log('\n');

  } catch (error) {
    console.error('\n❌ Demo error:', error.message);
    process.exit(1);
  }
}

runDemo().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
