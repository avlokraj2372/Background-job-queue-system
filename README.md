# QueueCTL - Background Job Queue System

A **production-grade CLI-based job queue system** built with Node.js, featuring:

- ✅ **Job Queue Management** - Enqueue, process, and track background jobs
- ✅ **Worker Pool** - Multiple concurrent workers with parallel job processing
- ✅ **Exponential Backoff** - Automatic retry with configurable exponential backoff
- ✅ **Dead Letter Queue (DLQ)** - Permanently failed jobs isolated and retriable
- ✅ **Persistent Storage** - SQLite database for durability across restarts
- ✅ **Configuration Management** - Configurable retry counts, timeouts, and backoff
- ✅ **CLI Interface** - Intuitive command-line interface for all operations
- ✅ **Graceful Shutdown** - Workers finish current jobs before stopping

---

## 📋 Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Architecture](#architecture)
- [CLI Commands](#cli-commands)
- [Usage Examples](#usage-examples)
- [Configuration](#configuration)
- [Job Lifecycle](#job-lifecycle)
- [Testing](#testing)
- [Performance & Reliability](#performance--reliability)
- [Assumptions & Trade-offs](#assumptions--trade-offs)
- [Troubleshooting](#troubleshooting)

---

## 🚀 Installation

### Prerequisites

- **Node.js** 14+ (recommended 16+)
- **npm** 6+

### Setup

```bash
# Clone the repository
git clone https://github.com/yourusername/queuectl.git
cd queuectl

# Install dependencies
npm install

# Make CLI executable (Linux/macOS)
chmod +x bin/queuectl.js

# Or create a symlink for global access
npm link
```

---

## ⚡ Quick Start

### 1. Enqueue a Job

```bash
queuectl enqueue '{"command":"echo hello world"}'
```

**Output:**
```
✓ Job enqueued successfully
  ID: a1b2c3d4-e5f6-47a8-b9c0-d1e2f3a4b5c6
  Command: echo hello world
  Max Retries: 3
```

### 2. Start Workers

```bash
queuectl worker start --count 2
```

**Output:**
```
✓ Started 2 worker(s)
  Workers started in background mode
  Press Ctrl+C to stop workers gracefully
```

### 3. Check Status

```bash
queuectl status
```

**Output:**
```
=== Queue Status ===
Status                  Count
Total                   10
Pending                 3
Processing              2
Completed               4
Failed                  0
Dead Letter Queue       1

=== Active Workers ===
Active: 2/2
Worker ID        Status          Current Job
worker-0         Running         a1b2c3d4-e5f6
worker-1         Running         d1e2f3a4-b5c6
```

### 4. Stop Workers

```bash
queuectl worker stop
```

---

## 🏗️ Architecture

### System Design

```
┌─────────────────────────────────────────────┐
│            CLI Interface (bin/cli.js)       │
│         (Enqueue, Worker, Status, DLQ)      │
└────────────────┬────────────────────────────┘
                 │
        ┌────────┴──────────┐
        │                   │
┌───────▼──────────┐ ┌──────▼────────────┐
│   Storage        │ │   Worker Pool     │
│   (SQLite)       │ │   (Multi-threaded)│
│                  │ │                   │
│  - jobs table    │ │  - Worker 1       │
│  - dlq table     │ │  - Worker 2       │
│  - config table  │ │  - Worker N       │
└──────────────────┘ └───────────────────┘
```

### Core Components

1. **Models** (`src/models.js`)
   - `Job` - Represents a background job
   - `JobState` - Enum for job states
   - `Config` - System configuration

2. **Storage** (`src/storage.js`)
   - SQLite-based persistence layer
   - Atomic operations for job state management
   - Configuration management
   - Statistics aggregation

3. **Worker** (`src/worker.js`)
   - Individual worker execution
   - Command execution with timeout handling
   - Backoff calculation and retry logic
   - WorkerPool for managing multiple workers

4. **CLI** (`src/cli.js`)
   - Command handlers
   - User-facing API
   - Output formatting and colored output

---

## 💻 CLI Commands

### Enqueue

```bash
queuectl enqueue '<json>'
```

Adds a new job to the queue.

**Parameters:**
- `json` - Job specification as JSON string

**Job Fields:**
- `id` - *(optional)* Unique job ID (auto-generated if omitted)
- `command` - *(required)* Command to execute
- `max_retries` - *(optional)* Maximum retry attempts (default: 3)

**Examples:**

```bash
# With auto-generated ID
queuectl enqueue '{"command":"sleep 2"}'

# With custom ID
queuectl enqueue '{"id":"backup-job-1","command":"./backup.sh"}'

# With custom retry count
queuectl enqueue '{"command":"npm test","max_retries":5}'
```

### Worker Management

#### Start Workers

```bash
queuectl worker start [count]
```

Starts one or more worker processes.

**Options:**
- `count` - Number of workers to start (default: 1)

**Examples:**

```bash
queuectl worker start
queuectl worker start 3
queuectl worker start --count 5
```

#### Stop Workers

```bash
queuectl worker stop
```

Gracefully stops all running workers.

### Status

```bash
queuectl status
```

Displays queue statistics and active worker information.

### List Jobs

```bash
queuectl list [state]
```

Lists jobs, optionally filtered by state.

**States:**
- `pending` - Waiting to be processed
- `processing` - Currently being executed
- `completed` - Successfully executed
- `failed` - Failed but retryable
- *(no state)* - Shows all jobs

**Examples:**

```bash
queuectl list pending
queuectl list --state completed
queuectl list failed
```

### Dead Letter Queue (DLQ)

#### List DLQ Jobs

```bash
queuectl dlq list
```

Shows all jobs that have permanently failed.

#### Retry DLQ Job

```bash
queuectl dlq retry <jobId>
```

Moves a job from DLQ back to pending queue for retry.

**Parameters:**
- `jobId` - The ID of the job to retry

**Example:**

```bash
queuectl dlq retry a1b2c3d4-e5f6-47a8
```

### Configuration

#### Set Configuration

```bash
queuectl config set <key> <value>
```

Updates a configuration value.

**Keys:**
- `max-retries` - Default max retries for new jobs (default: 3)
- `backoff-base` - Base for exponential backoff calculation (default: 2)
- `worker-timeout` - Job execution timeout in seconds (default: 300)

**Examples:**

```bash
queuectl config set max-retries 5
queuectl config set backoff-base 3
queuectl config set worker-timeout 600
```

#### Get Configuration

```bash
queuectl config get
```

Displays current configuration values.

---

## 📚 Usage Examples

### Example 1: Simple Echo Job

```bash
# Enqueue
queuectl enqueue '{"command":"echo Hello, World!"}'

# Start a worker
queuectl worker start

# Check status
queuectl status
```

### Example 2: Running Tests

```bash
# Enqueue test job with 2 retries
queuectl enqueue '{"command":"npm test","max_retries":2}'

# Start 2 workers
queuectl worker start --count 2

# Monitor status periodically
while true; do queuectl status; sleep 5; done
```

### Example 3: Batch Job Processing

```bash
# Enqueue multiple jobs
for i in {1..10}; do
  queuectl enqueue "{\"command\":\"sleep $((RANDOM % 5))\"}"
done

# Start multiple workers for parallel processing
queuectl worker start --count 4

# Check status
queuectl status
```

### Example 4: DLQ Recovery

```bash
# Check failed jobs
queuectl dlq list

# Retry a specific job
queuectl dlq retry job-uuid-here

# Verify it's back in the queue
queuectl list pending
```

### Example 5: Custom Configuration

```bash
# Increase retry count for critical jobs
queuectl config set max-retries 10

# Increase timeout for long-running jobs
queuectl config set worker-timeout 1800

# Verify changes
queuectl config get
```

---

## ⚙️ Configuration

### Default Configuration

The system stores configuration in `~/.queuectl/queue.db`:

| Parameter | Default | Description |
|-----------|---------|-------------|
| `max_retries` | 3 | Maximum retry attempts for failed jobs |
| `backoff_base` | 2.0 | Base for exponential backoff calculation |
| `worker_timeout` | 300 | Job execution timeout (seconds) |

### Exponential Backoff Formula

```
delay = backoff_base ^ attempts (in seconds)
```

**Example with backoff_base = 2:**
- Attempt 1 fail: wait 2^1 = 2 seconds
- Attempt 2 fail: wait 2^2 = 4 seconds
- Attempt 3 fail: wait 2^3 = 8 seconds
- After 3 attempts: move to DLQ

### Modifying Configuration

```bash
# Set new defaults
queuectl config set max-retries 5
queuectl config set backoff-base 3
queuectl config set worker-timeout 1200

# Verify
queuectl config get
```

---

## 🔄 Job Lifecycle

### States

```
PENDING → PROCESSING → COMPLETED ✓
   ↑          ↓
   └─ FAILED ←┘
        ↓
     (retry with backoff)
        ↓
   (if retryable)
      PENDING
        ↓
   (if not retryable)
      DEAD (→ DLQ)
```

### State Transitions

1. **PENDING** - Initial state when job is enqueued
2. **PROCESSING** - Worker starts executing the job
3. **COMPLETED** - Job executed successfully (exit code 0)
4. **FAILED** - Job failed (non-zero exit code) but can retry
5. **DEAD** - Job permanently failed, moved to DLQ

### Retry Logic

- On failure, job transitions to `PENDING` for retry
- Retries include exponential backoff delay
- After `max_retries` attempts, job moves to DLQ
- DLQ jobs can be manually retried via `queuectl dlq retry`

---

## 🧪 Testing

### Manual Test Suite

Run comprehensive tests without Jest dependency:

```bash
node tests/manual-test.js
```

**Output:**
```
🧪 Running QueueCTL Manual Tests...

--- Test 1: Basic Job Creation ---
✅ Job ID matches
✅ Job command matches
✅ Job state is pending
...

📊 Test Results:
   ✅ Passed: 14
   ❌ Failed: 0
   📈 Total:  14

🎉 All tests passed!
```

### Unit & Integration Tests (Jest)

```bash
# Install dev dependencies
npm install

# Run tests
npm test

# Run with coverage
npm test -- --coverage

# Watch mode
npm test -- --watch
```

### Test Scenarios

**Test 1: Basic Job Completes Successfully**
```bash
queuectl enqueue '{"command":"echo success"}'
queuectl worker start
sleep 2
queuectl status  # Should show completed job
```

**Test 2: Failed Job Retries with Backoff**
```bash
# Job that fails but then succeeds
queuectl enqueue '{"id":"retry-test","command":"exit 1"}'
queuectl worker start --count 1
# After backoff delays, monitor status
queuectl status
```

**Test 3: Multiple Workers Process Jobs Without Overlap**
```bash
# Enqueue multiple jobs
for i in {1..5}; do
  queuectl enqueue "{\"command\":\"sleep 2\"}"
done

# Start multiple workers
queuectl worker start --count 3

# Monitor - each job processed exactly once
queuectl status
```

**Test 4: Invalid Commands Fail Gracefully**
```bash
queuectl enqueue '{"command":"nonexistent-command-xyz"}'
queuectl worker start
sleep 2
queuectl list failed  # Should show failed job
queuectl dlq list     # After max retries, in DLQ
```

**Test 5: Job Data Survives Restart**
```bash
# Add jobs
queuectl enqueue '{"command":"echo 1"}'
queuectl enqueue '{"command":"echo 2"}'

# Start and then stop workers
queuectl worker start --count 1
# Wait a bit, then Ctrl+C

# Start again - jobs still there
queuectl status  # Jobs persist
```

---

## 📊 Performance & Reliability

### Features

✅ **Thread-Safe Operations** - Uses database-level locking for concurrent access
✅ **Graceful Shutdown** - Workers finish current job before exit
✅ **Persistence** - All data stored in SQLite, survives restarts
✅ **Timeout Handling** - Jobs with long execution times are managed
✅ **Error Recovery** - Failed jobs automatically retried with backoff
✅ **Resource Cleanup** - Proper cleanup of database connections

### Performance Characteristics

- **Job Enqueue**: O(1) - Direct DB insert
- **Job Retrieval**: O(1) - Direct DB lookup
- **Pending Jobs Query**: O(n) - Full scan, indexed on state
- **Status Report**: O(n) - Aggregates all jobs
- **Worker Pool**: Horizontal scaling with thread count

### Scalability Considerations

**For 1000+ Jobs:**
- Consider database indexes on frequently queried columns
- Monitor SQLite file size and perform periodic maintenance
- Distribute workers across multiple machines for production

**For High Throughput:**
- Increase worker count: `queuectl worker start --count 10`
- Optimize command execution time
- Use faster job storage (consider PostgreSQL for multi-instance)

---

## 📝 Assumptions & Trade-offs

### Assumptions

1. **Single Machine Deployment** - Current design assumes single-machine deployment
   - SQLite locks prevent multi-process access from different machines
   - For distributed: consider PostgreSQL + queues

2. **Command Execution** - Jobs are shell commands executed via `child_process.exec()`
   - Supports any command shell can execute
   - For complex logic: use scripts or binaries

3. **Time Precision** - ISO 8601 timestamps stored in SQLite
   - Sufficient for retry backoff calculations
   - Client machine time should be reasonably accurate

4. **Job Output** - Only stdout captured, stderr treated as error
   - Suitable for monitoring and debugging
   - Large outputs may increase database size

### Trade-offs Made

| Decision | Reason |
|----------|--------|
| SQLite over PostgreSQL | Easier setup, no external dependencies, suitable for single-machine |
| File-based storage in `~/.queuectl/` | Automatic persistence, no config needed |
| Exponential backoff only | Simple to implement, most common use case |
| No priority queues | Added complexity for marginal benefit in CLI context |
| Sequential execution per worker | Prevents resource exhaustion, simplicity |
| No distributed locking | Assumes single-machine, can be added for multi-instance |

### Potential Improvements

1. **Scheduled Jobs** - Add `run_at` field for delayed execution
2. **Job Priorities** - Implement priority queue for jobs
3. **Job Output Logging** - Store full logs separately instead of in DB
4. **Metrics Collection** - Track execution times, success rates, etc.
5. **Web Dashboard** - Simple status monitoring UI
6. **Multi-machine Support** - Use PostgreSQL + distributed locking
7. **Job Webhooks** - Call endpoints on job completion
8. **Batch Operations** - Process multiple jobs in one command

---

## 🔧 Troubleshooting

### Common Issues

#### 1. "Workers are already running" Error

**Problem:** Starting workers when they're still active from previous run

**Solution:**
```bash
# Kill any remaining node processes
pkill -f queuectl
# or specific termination
queuectl worker stop
```

#### 2. Jobs Not Processing

**Problem:** Jobs stay in PENDING state

**Verify:**
```bash
# Check if workers are running
queuectl status

# Check for failed jobs
queuectl list failed

# Check DLQ for permanently failed
queuectl dlq list

# View logs (if available)
node bin/queuectl.js worker start 1
```

#### 3. High Memory Usage

**Problem:** Database growing too large

**Solution:**
```bash
# Check database file size
ls -lh ~/.queuectl/queue.db

# Clear old completed jobs manually (with caution)
# Currently requires direct SQL manipulation
sqlite3 ~/.queuectl/queue.db "DELETE FROM jobs WHERE state='completed' AND datetime(updated_at) < datetime('now', '-30 days');"
```

#### 4. Timeout Errors on Long-Running Jobs

**Problem:** Jobs with execution time > 300 seconds fail

**Solution:**
```bash
# Increase timeout (in seconds)
queuectl config set worker-timeout 1800

# Or break job into smaller tasks
queuectl enqueue '{"command":"./long-task.sh --part 1"}'
queuectl enqueue '{"command":"./long-task.sh --part 2"}'
```

#### 5. Port Conflicts (if using web dashboard)

**Problem:** Cannot start web server

**Solution:**
```bash
# Use environment variable to set port (future feature)
# Currently supports only CLI, no web dashboard
```

### Debug Mode

For verbose logging, modify `src/worker.js` to add console output:

```javascript
// In worker.js run() method
console.log(`[DEBUG] Worker ${this.workerId} processing job ${job.id}`);
```

### Getting Help

1. Check `queuectl --help` for command reference
2. Review `README.md` for detailed documentation
3. Run manual tests: `node tests/manual-test.js`
4. Check job details: `queuectl list` and `queuectl status`

---

## 📦 Project Structure

```
queuectl/
├── bin/
│   └── queuectl.js           # CLI entry point
├── src/
│   ├── cli.js                # CLI command handlers
│   ├── models.js             # Job, JobState, Config models
│   ├── storage.js            # SQLite storage layer
│   └── worker.js             # Worker and WorkerPool classes
├── tests/
│   ├── queuectl.test.js      # Jest unit & integration tests
│   └── manual-test.js        # Standalone test script
├── package.json              # Dependencies and scripts
├── README.md                 # This file
└── .gitignore
```

---

## 📄 License

MIT

---

## 👨‍💻 Contributing

Contributions welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Open a Pull Request

---

## 📞 Support

For issues or questions:
1. Check the Troubleshooting section
2. Review test cases in `tests/manual-test.js`
3. Open an issue on GitHub

---

**Built with ❤️ for background job processing**
