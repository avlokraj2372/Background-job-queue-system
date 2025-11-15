#!/usr/bin/env node

/**
 * QueueCTL - CLI Background Job Queue System
 * Main entry point
 */

const { program } = require('commander');
const chalk = require('chalk');
const CLI = require('../src/cli');

const cli = new CLI();

program
  .name('queuectl')
  .description('CLI-based background job queue system with worker management and retry logic')
  .version('1.0.0');

// ===== ENQUEUE COMMAND =====
program
  .command('enqueue <json>')
  .description('Add a new job to the queue')
  .action((json) => {
    cli.enqueue(json);
  });

// ===== WORKER COMMANDS =====
const workerCmd = program
  .command('worker')
  .description('Manage worker processes');

workerCmd
  .command('start [count]')
  .description('Start one or more worker processes')
  .option('--count <n>', 'Number of workers to start (default: 1)', '1')
  .action((count) => {
    cli.workerStart(count);
  });

workerCmd
  .command('stop')
  .description('Stop running workers gracefully')
  .action(async () => {
    await cli.workerStop();
    process.exit(0);
  });

// ===== STATUS COMMAND =====
program
  .command('status')
  .description('Display summary of all job states and active workers')
  .action(async () => {
    await cli.status();
    process.exit(0);
  });

// ===== LIST COMMAND =====
program
  .command('list [state]')
  .description('List jobs by state (pending, processing, completed, failed)')
  .option('--state <state>', 'Filter by job state')
  .action(async (state, options) => {
    const filterState = options.state || state;
    await cli.list(filterState || null);
    process.exit(0);
  });

// ===== DLQ COMMANDS =====
const dlqCmd = program
  .command('dlq')
  .description('Manage Dead Letter Queue');

dlqCmd
  .command('list')
  .description('View all jobs in the Dead Letter Queue')
  .action(async () => {
    await cli.dlqList();
    process.exit(0);
  });

dlqCmd
  .command('retry <jobId>')
  .description('Retry a job from the Dead Letter Queue')
  .action(async (jobId) => {
    await cli.dlqRetry(jobId);
    process.exit(0);
  });

// ===== CONFIG COMMANDS =====
const configCmd = program
  .command('config')
  .description('Manage system configuration');

configCmd
  .command('set <key> <value>')
  .description('Set a configuration value')
  .action(async (key, value) => {
    await cli.configSet(key, value);
    process.exit(0);
  });

configCmd
  .command('get')
  .description('Display current configuration')
  .action(async () => {
    await cli.configGet();
    process.exit(0);
  });

// ===== HELP =====
program
  .on('--help', () => {
    console.log('');
    console.log(chalk.cyan('Examples:'));
    console.log('  $ queuectl enqueue \'{"command":"echo hello"}\'');
    console.log('  $ queuectl worker start --count 3');
    console.log('  $ queuectl status');
    console.log('  $ queuectl list pending');
    console.log('  $ queuectl dlq list');
    console.log('  $ queuectl config set max-retries 5');
    console.log('');
    console.log(chalk.cyan('Documentation:'));
    console.log('  For more info, check the README.md file');
    console.log('');
  });

// Parse command line arguments
program.parse(process.argv);

// Show help if no command provided
if (process.argv.length === 2) {
  program.outputHelp();
}
