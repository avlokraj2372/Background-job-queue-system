# QueueCTL - Setup & Installation Guide

## Prerequisites

- **Node.js** 14+ (LTS recommended: 18 or 20)
- **npm** 6+
- **Operating System**: Linux, macOS, or Windows

### Check Prerequisites

```bash
# Check Node.js version
node --version
# Output should be v14.0.0 or higher

# Check npm version
npm --version
# Output should be 6.0.0 or higher
```

### Install Node.js (if not installed)

**Windows/macOS:**
- Download from [nodejs.org](https://nodejs.org/)
- Follow installation wizard
- Restart terminal/command prompt

**Linux (Ubuntu/Debian):**
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

**Linux (Fedora/CentOS):**
```bash
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo dnf install -y nodejs
```

---

## Installation Steps

### Option 1: Clone & Setup (Recommended for Development)

```bash
# Clone the repository
git clone https://github.com/yourusername/queuectl.git
cd queuectl

# Install dependencies
npm install

# Verify installation
node bin/queuectl.js --help
```

### Option 2: Quick Setup Script

**Linux/macOS:**
```bash
chmod +x quickstart.sh
./quickstart.sh
```

**Windows (PowerShell):**
```powershell
.\quickstart.bat
```

**Or manually:**
```bash
npm install
node tests/manual-test.js  # Run tests
```

### Option 3: Global Installation (Optional)

```bash
# Create symlink for global access
npm link

# Now you can use from anywhere
queuectl --help
queuectl enqueue '{"command":"echo hello"}'
```

---

## Verify Installation

### Quick Verification

```bash
# Show help
node bin/queuectl.js --help

# Show version
node bin/queuectl.js --version

# Expected output:
# Usage: queuectl [options] [command]
# ...
```

### Run Tests

```bash
# Run comprehensive manual tests
node tests/manual-test.js

# Expected output:
# 🧪 Running QueueCTL Manual Tests...
# ✅ Test 1: Basic Job Creation
# ...
# 🎉 All tests passed!
```

### First Job

```bash
# Enqueue a simple job
node bin/queuectl.js enqueue '{"command":"echo Hello QueueCTL"}'

# Check status
node bin/queuectl.js status

# Start a worker to process it
node bin/queuectl.js worker start

# Wait for completion, then press Ctrl+C
```

---

## Project Structure

```
queuectl/
├── bin/
│   └── queuectl.js              # CLI entry point
├── src/
│   ├── cli.js                   # Command handlers
│   ├── models.js                # Data models
│   ├── storage.js               # SQLite persistence
│   ├── worker.js                # Job execution
│   └── index.js                 # Main export
├── tests/
│   ├── manual-test.js           # Standalone tests
│   └── queuectl.test.js         # Jest tests
├── package.json                 # Dependencies
├── README.md                    # Usage guide
├── ARCHITECTURE.md              # Design document
├── SETUP.md                     # This file
├── LICENSE                      # MIT License
└── .gitignore
```

---

## Storage Location

QueueCTL stores all data in a hidden directory:

**Linux/macOS:**
```
~/.queuectl/
├── queue.db        # SQLite database
```

**Windows:**
```
C:\Users\<YourUsername>\.queuectl\
├── queue.db        # SQLite database
```

### Access Data

```bash
# View database directly (if sqlite3 installed)
sqlite3 ~/.queuectl/queue.db

# List all tables
.tables

# Query jobs table
SELECT id, command, state, attempts FROM jobs;

# Exit SQLite
.quit
```

---

## Configuration

### Initial Configuration

Default values are automatically set:

| Parameter | Default | How to Change |
|-----------|---------|---------------|
| `max_retries` | 3 | `queuectl config set max-retries 5` |
| `backoff_base` | 2.0 | `queuectl config set backoff-base 3` |
| `worker_timeout` | 300 (5 min) | `queuectl config set worker-timeout 600` |

### View Current Configuration

```bash
node bin/queuectl.js config get
```

### Update Configuration

```bash
# Increase retry attempts
node bin/queuectl.js config set max-retries 10

# Change backoff base (higher = more aggressive backoff)
node bin/queuectl.js config set backoff-base 3

# Increase timeout for long-running jobs (in seconds)
node bin/queuectl.js config set worker-timeout 1800
```

---

## Usage Overview

### 1. Enqueue a Job

```bash
node bin/queuectl.js enqueue '{"command":"echo hello"}'
```

### 2. Start Workers

```bash
# Start 1 worker
node bin/queuectl.js worker start

# Or start multiple workers
node bin/queuectl.js worker start --count 3
```

### 3. Monitor Progress

```bash
# In another terminal
node bin/queuectl.js status

# Or list jobs by state
node bin/queuectl.js list pending
node bin/queuectl.js list completed
```

### 4. Handle Failed Jobs

```bash
# View Dead Letter Queue
node bin/queuectl.js dlq list

# Retry a job
node bin/queuectl.js dlq retry <job-id>
```

### 5. Stop Workers

```bash
# Graceful shutdown (finishes current jobs)
node bin/queuectl.js worker stop

# Or Ctrl+C in worker terminal
```

---

## Common Issues & Solutions

### Issue 1: "npm: command not found"

**Solution:** Node.js/npm not installed
```bash
# Verify installation
node --version
npm --version

# If not found, install from nodejs.org
```

### Issue 2: Permission Denied on Linux/macOS

**Solution:** Make scripts executable
```bash
chmod +x bin/queuectl.js
chmod +x quickstart.sh
```

### Issue 3: "Cannot find module 'sqlite3'"

**Solution:** Dependencies not installed
```bash
npm install
```

### Issue 4: Database Locked Error

**Solution:** Another process is using the database
```bash
# Check for running workers
ps aux | grep queuectl  # Linux/macOS
tasklist | findstr node # Windows

# Kill any orphaned processes
pkill -f queuectl  # Linux/macOS
taskkill /F /IM node.exe # Windows (use with caution)
```

### Issue 5: Worker Not Processing Jobs

**Solution:** Check logs
```bash
# Verify jobs are pending
node bin/queuectl.js list pending

# Check worker status
node bin/queuectl.js status

# Start worker with debug info
node bin/queuectl.js worker start 1
# Watch for messages
```

### Issue 6: Long Job Timeouts

**Solution:** Increase timeout
```bash
# Current timeout: 300 seconds (5 minutes)
# Increase to 30 minutes:
node bin/queuectl.js config set worker-timeout 1800

# Then start worker
node bin/queuectl.js worker start
```

---

## Development Setup

### For Contributing/Development

```bash
# Clone repository
git clone <repository-url>
cd queuectl

# Install with dev dependencies
npm install

# Run tests
npm test

# Run tests with coverage
npm test -- --coverage

# Watch mode for TDD
npm test -- --watch

# Lint code
npm run lint
```

### Environment Variables (Optional)

```bash
# Custom database location
export QUEUECTL_DB_PATH=/custom/path/queue.db

# For Windows:
set QUEUECTL_DB_PATH=C:\custom\path\queue.db
```

---

## Troubleshooting Installation

### Verify All Components

```bash
# 1. Check Node.js
node --version

# 2. Check npm
npm --version

# 3. Check if queuectl can be run
node bin/queuectl.js --version

# 4. Check if database creates properly
node bin/queuectl.js config get

# 5. Run tests
node tests/manual-test.js
```

### Clear and Reinstall

```bash
# Remove dependencies
rm -rf node_modules package-lock.json

# Clear npm cache
npm cache clean --force

# Reinstall
npm install

# Verify
node tests/manual-test.js
```

### System-Specific Issues

**macOS - Homebrew Installation:**
```bash
# Install Node.js via Homebrew
brew install node

# Verify
node --version
npm --version
```

**Windows - PowerShell Execution Policy:**
```powershell
# If scripts won't run:
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser

# Then try:
.\quickstart.bat
```

---

## Next Steps

After successful installation:

1. **Read the README.md** - Full feature documentation
2. **Review ARCHITECTURE.md** - System design details
3. **Run demo.js** - Interactive feature demonstration
4. **Try the examples** - Test with sample jobs
5. **Check tests** - Review test cases for implementation details

### Quick Start Commands

```bash
# View all available commands
node bin/queuectl.js --help

# Example: Simple echo job
node bin/queuectl.js enqueue '{"command":"echo working perfectly"}'

# Example: Run a script
node bin/queuectl.js enqueue '{"command":"./my-script.sh"}'

# Example: Run with specific retries
node bin/queuectl.js enqueue '{"command":"npm test","max_retries":5}'

# Start processing
node bin/queuectl.js worker start --count 2

# Monitor in another terminal
watch 'node bin/queuectl.js status'  # Linux/macOS
# Or on Windows:
cmd /c "for /l %N in () do @node bin/queuectl.js status & timeout /t 2"
```

---

## Getting Help

### Documentation

- **README.md** - User guide and API reference
- **ARCHITECTURE.md** - System architecture and design
- **Manual Tests** - `node tests/manual-test.js` - Demonstrates all features
- **Code Comments** - Source code is well-commented

### Running Examples

```bash
# Start fresh test database
rm ~/.queuectl/queue.db

# Run manual tests
node tests/manual-test.js

# Run feature demo
node demo.js
```

### Debugging

```bash
# Add debug output to test specific functionality
NODE_DEBUG=http,net node bin/queuectl.js worker start 1

# Or modify src/cli.js to add console.log statements
```

---

## Performance Tuning

### For Development

```bash
# Default setup is fine for testing
node bin/queuectl.js worker start --count 1
```

### For Production-Like Testing

```bash
# Simulate multiple workers
node bin/queuectl.js worker start --count 4

# Increase default retries
node bin/queuectl.js config set max-retries 10

# Increase timeout for complex jobs
node bin/queuectl.js config set worker-timeout 3600
```

### Monitor Resource Usage

```bash
# Linux/macOS - Watch memory usage
watch 'ps aux | grep queuectl'

# Windows - Task Manager
taskmgr.exe
```

---

## Advanced Setup

### Docker Setup (Optional)

```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY . .

RUN npm install --production

ENTRYPOINT ["node", "bin/queuectl.js"]
```

Build and run:
```bash
docker build -t queuectl .
docker run -v ~/.queuectl:/root/.queuectl queuectl status
```

### CI/CD Integration

```yaml
# GitHub Actions example
name: QueueCTL Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: '18'
      - run: npm install
      - run: npm test
      - run: node tests/manual-test.js
```

---

## Support & Resources

- **GitHub Issues** - Report bugs
- **Discussions** - Ask questions
- **README.md** - Feature documentation
- **ARCHITECTURE.md** - Technical design
- **Source Code** - Well-commented implementation

---

## Checklist

- [ ] Node.js 14+ installed
- [ ] npm installed and verified
- [ ] Repository cloned or downloaded
- [ ] `npm install` completed successfully
- [ ] Manual tests pass: `node tests/manual-test.js`
- [ ] First job enqueued successfully
- [ ] Worker started and processed jobs
- [ ] Configuration updated and verified
- [ ] README.md read
- [ ] Ready to use!

---

**Setup Version:** 1.0  
**Last Updated:** November 2025  
**Status:** Production-Ready
