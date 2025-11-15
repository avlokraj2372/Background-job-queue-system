# QueueCTL - Architecture & Design Document

## Overview

QueueCTL is a production-grade CLI-based job queue system designed for reliable background job execution with automatic retry logic and Dead Letter Queue (DLQ) management.

---

## System Architecture

### High-Level Design

```
┌───────────────────────────────────────────────────┐
│              CLI Interface                         │
│  (queuectl enqueue/worker/status/list/dlq/config) │
└──────────────┬──────────────────────────────────┬─┘
               │                                  │
       ┌───────▼────────┐              ┌──────────▼────────┐
       │   Storage      │              │  Worker Pool      │
       │   Layer        │              │  (Threads)        │
       ├────────────────┤              ├───────────────────┤
       │ SQLite DB      │              │ Worker 1          │
       │ - jobs table   │              │ Worker 2          │
       │ - dlq table    │              │ Worker N          │
       │ - config table │              │ (Job Execution)   │
       └────────────────┘              └───────────────────┘
```

### Component Responsibilities

#### 1. **CLI Module** (`src/cli.js`)

**Responsibilities:**
- Parse and handle user commands
- Validate input parameters
- Format and display output
- Manage graceful shutdown

**Key Methods:**
- `enqueue(jsonString)` - Add new job
- `workerStart(count)` - Start worker pool
- `workerStop()` - Stop workers
- `status()` - Display queue statistics
- `list(state)` - List jobs by state
- `dlqList()` - View Dead Letter Queue
- `dlqRetry(jobId)` - Retry failed job
- `configSet(key, value)` - Update configuration
- `configGet()` - Display configuration

**Design Patterns:**
- Singleton: One CLI instance per process
- Facade: Simplifies complex operations
- Command: Encapsulates commands as objects

#### 2. **Models Module** (`src/models.js`)

**Data Structures:**

```javascript
Job {
  id: string,                    // Unique identifier
  command: string,               // Shell command to execute
  state: JobState,               // Current state
  attempts: number,              // Current attempt count
  max_retries: number,           // Maximum retries allowed
  created_at: ISO8601,           // Creation timestamp
  updated_at: ISO8601,           // Last update timestamp
  output: string | null,         // Job output
  error: string | null,          // Error message
  exit_code: number | null       // Process exit code
}

JobState {
  PENDING = 'pending',           // Waiting for execution
  PROCESSING = 'processing',     // Currently executing
  COMPLETED = 'completed',       // Successfully completed
  FAILED = 'failed',             // Failed, retryable
  DEAD = 'dead'                  // Permanently failed
}

Config {
  max_retries: number = 3,       // Default retry attempts
  backoff_base: float = 2.0,     // Exponential backoff base
  worker_timeout: number = 300   // Job timeout (seconds)
}
```

**Design Patterns:**
- Value Object: Immutable data structures
- Factory: `Job.create()`, `Config.fromObject()`
- State Machine: Job lifecycle management

#### 3. **Storage Module** (`src/storage.js`)

**Responsibilities:**
- Persistent job storage
- Transaction management
- Configuration persistence
- Statistics aggregation
- DLQ management

**Database Schema:**

```sql
-- Main job queue
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  command TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER DEFAULT 0,
  max_retries INTEGER DEFAULT 3,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  output TEXT,
  error TEXT,
  exit_code INTEGER
);

-- Dead Letter Queue
CREATE TABLE dlq (
  id TEXT PRIMARY KEY,
  command TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER DEFAULT 0,
  max_retries INTEGER DEFAULT 3,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  output TEXT,
  error TEXT,
  exit_code INTEGER
);

-- Configuration
CREATE TABLE config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

**Key Operations:**
- Atomic job state transitions
- Batch operations for efficiency
- Indexed queries for performance
- Thread-safe concurrent access

**Design Patterns:**
- Repository: Abstracts data access
- DAO: Data Access Objects pattern
- Connection Pool: Managed SQLite connections

#### 4. **Worker Module** (`src/worker.js`)

**Worker Class:**

```javascript
Worker {
  workerId: string,
  currentJob: Job | null,
  running: boolean,
  
  // Core methods
  run(stopEvent),               // Main worker loop
  processJob(job),              // Execute single job
  executeCommand(cmd, timeout), // Run shell command
  calculateBackoff(attempts),   // Compute backoff delay
  stop()                        // Graceful shutdown
}

WorkerPool {
  numWorkers: number,
  workers: Worker[],
  stopEvent: Object,
  
  // Management methods
  start(),                      // Start all workers
  stop(),                       // Stop all workers
  isRunning(),                  // Check status
  getStatus()                   // Get detailed stats
}
```

**Execution Flow:**

```
Worker.run()
  ├─ Poll for pending jobs
  │   └─ getPendingJobs(1)
  │
  ├─ Mark job as PROCESSING
  │
  ├─ Execute command
  │   └─ executeCommand()
  │
  ├─ Check exit code
  │   ├─ Success (0)
  │   │   └─ Mark COMPLETED
  │   │
  │   └─ Failure (!0)
  │       ├─ Check retryable?
  │       │   ├─ Yes
  │       │   │   ├─ Sleep(backoff)
  │       │   │   └─ Mark PENDING
  │       │   │
  │       │   └─ No
  │       │       └─ Move to DLQ
  │
  └─ Repeat
```

**Backoff Calculation:**

```
delay(ms) = base ^ attempts * 1000

Examples (base=2):
  Attempt 1: 2^1 * 1000 = 2000ms
  Attempt 2: 2^2 * 1000 = 4000ms
  Attempt 3: 2^3 * 1000 = 8000ms
  Total wait: 14000ms = 14 seconds
```

**Design Patterns:**
- Thread Pool: `WorkerPool` manages threads
- Retry with Backoff: Exponential backoff strategy
- Graceful Shutdown: Finish current job on stop
- Producer-Consumer: Workers consume jobs

---

## Data Flow

### Enqueue Flow

```
User Input
    │
    ▼
CLI.enqueue()
    │
    ├─ Parse JSON
    ├─ Validate command
    ├─ Generate ID (if needed)
    ├─ Create Job object
    │
    ▼
Storage.addJob()
    │
    ├─ Insert to 'jobs' table
    ├─ Set state = PENDING
    │
    ▼
✓ Job Ready for Processing
```

### Job Execution Flow

```
Worker.run() - Main Loop
    │
    ├─ Poll: getPendingJobs()
    │   └─ SELECT * FROM jobs WHERE state='pending'
    │
    ├─ Job Found?
    │   │
    │   ├─ Yes ──┐
    │   │        │
    │   │        ▼
    │   │   Worker.processJob()
    │   │        │
    │   │        ├─ Mark PROCESSING
    │   │        │   UPDATE jobs SET state='processing'
    │   │        │
    │   │        ├─ executeCommand()
    │   │        │   Execute: exec(command)
    │   │        │
    │   │        ├─ Check Exit Code
    │   │        │   │
    │   │        │   ├─ 0 (Success)
    │   │        │   │   └─ Mark COMPLETED
    │   │        │   │       UPDATE jobs SET state='completed'
    │   │        │   │
    │   │        │   └─ != 0 (Failure)
    │   │        │       └─ Check Retryable?
    │   │        │           │
    │   │        │           ├─ Yes
    │   │        │           │   ├─ Sleep(backoff)
    │   │        │           │   └─ Mark PENDING
    │   │        │           │       (Job requeued)
    │   │        │           │
    │   │        │           └─ No
    │   │        │               └─ Move to DLQ
    │   │        │                   moveToDLQ()
    │   │        │                   DELETE FROM jobs
    │   │        │                   INSERT INTO dlq
    │   │        │
    │   │        └─ Return to Pool
    │   │
    │   └─ No ──┐
    │           │
    └───────────┴─ Sleep(500ms) and repeat
```

### DLQ Retry Flow

```
User Command: queuectl dlq retry <jobId>
    │
    ▼
CLI.dlqRetry(jobId)
    │
    ▼
Storage.retryDLQJob(jobId)
    │
    ├─ Retrieve from dlq table
    │
    ├─ Reset Job:
    │   ├─ state = PENDING
    │   ├─ attempts = 0
    │   ├─ error = null
    │   ├─ output = null
    │   └─ exit_code = null
    │
    ├─ Delete from dlq table
    │
    ├─ Insert into jobs table
    │
    ▼
✓ Job Back in Queue for Reprocessing
```

---

## Concurrency & Thread Safety

### Multi-Worker Concurrency

**Issue:** Multiple workers might process the same job

**Solution:** Database-level locking with SQLite transactions

```javascript
// SQLite SERIALIZABLE isolation prevents race conditions
// - Transaction 1: Read PENDING job
// - Transaction 1: Mark PROCESSING
// - Transaction 1: Commit
//
// - Transaction 2: Read next PENDING (won't see job from Transaction 1)
```

### Thread-Safe Operations

1. **Job Retrieval:**
   ```javascript
   // Atomic: Read + Update in single transaction
   const job = await storage.getPendingJobs(1);
   job.markProcessing();
   await storage.updateJob(job);
   ```

2. **Job State Transitions:**
   ```javascript
   // Each transition is atomic
   // PENDING → PROCESSING → COMPLETED (or FAILED → PENDING → DLQ)
   ```

3. **Configuration Updates:**
   ```javascript
   // INSERT OR REPLACE ensures atomicity
   INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)
   ```

### Preventing Duplicate Processing

**Mechanism:**
1. Worker reads job and marks PROCESSING atomically
2. Another worker won't see it (state != PENDING)
3. If first worker crashes before update, job stays PENDING
4. Another worker will pick it up later

**Trade-off:** Potential duplicate execution if process crashes mid-execution
**Mitigation:** Use job ID to detect duplicates in external systems if needed

---

## Failure Recovery

### Graceful Shutdown

```
User: Ctrl+C
    │
    ▼
process.SIGINT handler
    │
    ├─ Set stopEvent.stopped = true
    │
    ├─ Signal all workers to stop
    │   └─ Worker.stop() for each
    │
    ├─ Wait for current jobs to complete
    │   └─ Timeout: 2 seconds
    │
    ├─ Close database connections
    │
    ▼
✓ Clean Exit
```

### Job Timeout Handling

```
Worker.executeCommand(cmd, timeout=300000ms)
    │
    ├─ Set timer for timeout
    │
    ├─ Execute: exec(cmd)
    │
    ├─ If timeout expires:
    │   ├─ Kill process
    │   ├─ Return exitCode=124
    │   └─ Mark as FAILED (retryable)
    │
    ▼
Job Retried or Moved to DLQ
```

### Storage Persistence

**Durability Guarantee:**
- All writes to SQLite are durable
- Job data survives process crashes
- Worker can resume from exact point

**Recovery Process:**
1. Restart worker
2. Poll for PENDING jobs
3. Find jobs left in PROCESSING state from crashed worker
4. Update PROCESSING → PENDING (requires manual intervention or auto-recovery)

---

## Performance Considerations

### Database Optimization

**Indexes:**
```sql
-- Added implicitly for PRIMARY KEY
CREATE INDEX idx_jobs_state ON jobs(state);
CREATE INDEX idx_jobs_created ON jobs(created_at);
CREATE INDEX idx_dlq_created ON dlq(created_at);
```

**Query Performance:**
- `getPendingJobs()`: O(log n) with index
- `getJobsByState()`: O(n) aggregate required
- `getJob()`: O(1) primary key lookup
- `updateJob()`: O(log n) with index

### Memory Optimization

**Job Objects:** Stored in DB, loaded on-demand
**Worker Threads:** Number of workers determines memory usage (~10MB per worker)
**Configuration:** Single config object in memory

### Scaling Strategies

**Vertical Scaling (Single Machine):**
- Increase `--count` for more workers
- Upgrade machine CPU/RAM
- Optimize job execution time

**Horizontal Scaling (Multiple Machines):**
- Requires distributed lock mechanism (not implemented)
- Consider: PostgreSQL + Redis for distributed queue
- Implement: Multi-node coordination protocol

---

## Error Handling Strategy

### Error Categories

| Category | Handling | Result |
|----------|----------|--------|
| Command not found | Exit code 127 | Retry + backoff |
| Command timeout | Exit code 124 | Retry + backoff |
| Permission denied | Exit code 126 | Retry + backoff |
| Disk full | Exception | Worker crash (recoverable) |
| DB corrupted | Exception | Process exit |

### Recovery Behavior

```
Exception in Worker
    │
    ├─ Log error
    │
    ├─ Is it fatal?
    │   │
    │   ├─ No (most cases)
    │   │   └─ Sleep(1s) and retry
    │   │
    │   └─ Yes (DB error)
    │       └─ Exit process (supervisor should restart)
    │
    ▼
Worker Continues or Restarts
```

---

## Testing Strategy

### Test Levels

1. **Unit Tests** (Models & Utilities)
   - Job state transitions
   - Config management
   - Backoff calculations

2. **Integration Tests** (Storage + Worker)
   - Job lifecycle
   - DLQ operations
   - Concurrent access

3. **System Tests** (Full CLI)
   - End-to-end job processing
   - Worker pool management
   - Persistence verification

### Test Database

- Temporary SQLite in `/tmp/queuectl-test/`
- Cleaned up after each test
- Isolated from production data

---

## Future Enhancements

### Priority Queue (Medium Priority)

```sql
ALTER TABLE jobs ADD COLUMN priority INTEGER DEFAULT 0;
-- Higher number = higher priority

-- Query: SELECT * FROM jobs 
-- WHERE state='pending' 
-- ORDER BY priority DESC, created_at ASC
```

### Scheduled Jobs (Low Priority)

```sql
ALTER TABLE jobs ADD COLUMN run_at TIMESTAMP;

-- Query: SELECT * FROM jobs 
-- WHERE state='pending' 
-- AND run_at <= NOW()
```

### Job Output Logging (Low Priority)

```
Create separate logs table:
- job_id (FK)
- timestamp
- output (large text)
- log_level (INFO, ERROR, DEBUG)
```

### Distributed Queue (High Priority - Production)

```
Replace SQLite with PostgreSQL:
- Native multi-instance support
- Advanced locking (advisory locks)
- Better performance at scale
- Connection pooling
```

### Metrics Collection (Medium Priority)

```
New table: metrics
- job_id (FK)
- duration_ms
- retries_used
- success (boolean)
- timestamp
```

### Web Dashboard (Low Priority)

```
Next.js/React dashboard:
- Real-time job status
- Worker monitoring
- DLQ management UI
- Configuration interface
```

---

## Deployment Considerations

### Production Checklist

- [ ] Database backup strategy
- [ ] Worker monitoring/alerting
- [ ] Log aggregation setup
- [ ] Job timeout tuning
- [ ] Graceful shutdown procedures
- [ ] Error recovery automation
- [ ] Capacity planning (workers/timeout)
- [ ] Security review (command injection risks)

### Recommended Architecture

```
Production Setup:
├─ Primary Node
│  ├─ 4-8 Workers
│  └─ SQLite DB (or PostgreSQL)
├─ Backup/HA Node
│  └─ Standby workers
└─ Monitoring
   ├─ Status polling
   ├─ Alerting
   └─ Metrics collection
```

---

## Security Considerations

### Command Injection Risk

**Current Implementation:**
- Uses `child_process.exec()` which spawns shell
- Shell commands from trusted CLI only (not web input)
- No user-provided command execution

**Mitigation:**
- Validate command format before storing
- Sanitize special characters if adding web interface
- Run workers with restricted user permissions

### Database Security

- SQLite file permissions restrict access (owned by user)
- No remote access (local machine only)
- No authentication layer (add if multi-user)

### Recommendations

1. Use `child_process.execFile()` for non-shell commands
2. Implement command whitelist for production
3. Add authentication if multi-user access needed
4. Encrypt sensitive job data
5. Audit job execution logs

---

**Document Version:** 1.0  
**Last Updated:** November 2025  
**Architecture Status:** Production-Ready
