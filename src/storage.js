/**
 * Persistent Storage using SQLite
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const os = require('os');
const fs = require('fs');
const { Job, JobState, Config } = require('./models');

class Storage {
  constructor(dbPath = null) {
    if (!dbPath) {
      const dataDir = path.join(os.homedir(), '.queuectl');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      dbPath = path.join(dataDir, 'queue.db');
    }
    this.dbPath = dbPath;
    this.db = new sqlite3.Database(dbPath);
    this.db.configure('busyTimeout', 5000);
    this.initializeSchema();
  }

  initializeSchema() {
    this.db.serialize(() => {
      // Jobs table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          command TEXT NOT NULL,
          state TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          max_retries INTEGER NOT NULL DEFAULT 3,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          output TEXT,
          error TEXT,
          exit_code INTEGER
        )
      `);

      // DLQ table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS dlq (
          id TEXT PRIMARY KEY,
          command TEXT NOT NULL,
          state TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          max_retries INTEGER NOT NULL DEFAULT 3,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          output TEXT,
          error TEXT,
          exit_code INTEGER
        )
      `);

      // Configuration table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS config (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `, () => {
        // Initialize default config if not exists
        this.db.get('SELECT COUNT(*) as count FROM config', (err, row) => {
          if (err) return;
          if (row.count === 0) {
            const defaultConfig = new Config();
            this.db.run('INSERT INTO config (key, value) VALUES (?, ?)', 
              ['max_retries', defaultConfig.max_retries.toString()]);
            this.db.run('INSERT INTO config (key, value) VALUES (?, ?)', 
              ['backoff_base', defaultConfig.backoff_base.toString()]);
            this.db.run('INSERT INTO config (key, value) VALUES (?, ?)', 
              ['worker_timeout', defaultConfig.worker_timeout.toString()]);
          }
        });
      });
    });
  }

  // ===== Job Operations =====

  addJob(job) {
    return new Promise((resolve, reject) => {
      const obj = job instanceof Job ? job.toObject() : job;
      this.db.run(
        `INSERT INTO jobs (id, command, state, attempts, max_retries, created_at, updated_at, output, error, exit_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          obj.id,
          obj.command,
          obj.state,
          obj.attempts,
          obj.max_retries,
          obj.created_at,
          obj.updated_at,
          obj.output,
          obj.error,
          obj.exit_code,
        ],
        function(err) {
          if (err) reject(err);
          else resolve({ id: obj.id });
        }
      );
    });
  }

  getJob(jobId) {
    return new Promise((resolve, reject) => {
      this.db.get('SELECT * FROM jobs WHERE id = ?', [jobId], (err, row) => {
        if (err) reject(err);
        else resolve(row ? Job.fromObject(row) : null);
      });
    });
  }

  updateJob(job) {
    return new Promise((resolve, reject) => {
      const obj = job instanceof Job ? job.toObject() : job;
      this.db.run(
        `UPDATE jobs 
         SET command = ?, state = ?, attempts = ?, max_retries = ?, updated_at = ?, 
             output = ?, error = ?, exit_code = ?
         WHERE id = ?`,
        [
          obj.command,
          obj.state,
          obj.attempts,
          obj.max_retries,
          obj.updated_at,
          obj.output,
          obj.error,
          obj.exit_code,
          obj.id,
        ],
        function(err) {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  getJobsByState(state) {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM jobs WHERE state = ? ORDER BY created_at ASC',
        [state],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows ? rows.map(r => Job.fromObject(r)) : []);
        }
      );
    });
  }

  getPendingJobs(limit = 1) {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM jobs WHERE state = ? ORDER BY created_at ASC LIMIT ?',
        [JobState.PENDING, limit],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows ? rows.map(r => Job.fromObject(r)) : []);
        }
      );
    });
  }

  getAllJobs() {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM jobs ORDER BY created_at DESC',
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows ? rows.map(r => Job.fromObject(r)) : []);
        }
      );
    });
  }

  removeJob(jobId) {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM jobs WHERE id = ?', [jobId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  // ===== DLQ Operations =====

  moveToDLQ(job) {
    return new Promise(async (resolve, reject) => {
      try {
        const obj = job instanceof Job ? job.toObject() : job;
        obj.state = JobState.DEAD;
        obj.updated_at = new Date().toISOString();

        // Add to DLQ
        await this.addJobToDLQ(obj);
        
        // Remove from main queue
        await this.removeJob(obj.id);
        
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  }

  addJobToDLQ(job) {
    return new Promise((resolve, reject) => {
      const obj = job instanceof Job ? job.toObject() : job;
      this.db.run(
        `INSERT INTO dlq (id, command, state, attempts, max_retries, created_at, updated_at, output, error, exit_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          obj.id,
          obj.command,
          obj.state,
          obj.attempts,
          obj.max_retries,
          obj.created_at,
          obj.updated_at,
          obj.output,
          obj.error,
          obj.exit_code,
        ],
        function(err) {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  getDLQJobs() {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM dlq ORDER BY created_at DESC',
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows ? rows.map(r => Job.fromObject(r)) : []);
        }
      );
    });
  }

  getJobFromDLQ(jobId) {
    return new Promise((resolve, reject) => {
      this.db.get('SELECT * FROM dlq WHERE id = ?', [jobId], (err, row) => {
        if (err) reject(err);
        else resolve(row ? Job.fromObject(row) : null);
      });
    });
  }

  removeFromDLQ(jobId) {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM dlq WHERE id = ?', [jobId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  retryDLQJob(jobId) {
    return new Promise(async (resolve, reject) => {
      try {
        const job = await this.getJobFromDLQ(jobId);
        if (!job) {
          reject(new Error('Job not found in DLQ'));
          return;
        }

        // Reset job state
        job.state = JobState.PENDING;
        job.attempts = 0;
        job.error = null;
        job.output = null;
        job.exit_code = null;
        job.updateTimestamp();

        // Remove from DLQ
        await this.removeFromDLQ(jobId);

        // Add back to main queue
        await this.addJob(job);

        resolve(job);
      } catch (err) {
        reject(err);
      }
    });
  }

  // ===== Configuration =====

  getConfig() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT key, value FROM config', (err, rows) => {
        if (err) reject(err);
        else {
          const config = new Config();
          if (rows) {
            rows.forEach(row => {
              if (row.key in config) {
                const parsed = parseFloat(row.value);
                config[row.key] = isNaN(parsed) ? row.value : parsed;
              }
            });
          }
          resolve(config);
        }
      });
    });
  }

  updateConfigValue(key, value) {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)',
        [key, value.toString()],
        function(err) {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  }

  // ===== Statistics =====

  getStats() {
    return new Promise((resolve, reject) => {
      this.db.all(
        `SELECT state, COUNT(*) as count FROM jobs GROUP BY state`,
        async (err, rows) => {
          if (err) reject(err);
          else {
            const stats = {
              total: 0,
              pending: 0,
              processing: 0,
              completed: 0,
              failed: 0,
              dlq: 0,
            };

            if (rows) {
              rows.forEach(row => {
                stats[row.state] = row.count;
                stats.total += row.count;
              });
            }

            // Get DLQ count
            this.db.get('SELECT COUNT(*) as count FROM dlq', (err, row) => {
              if (!err && row) {
                stats.dlq = row.count;
              }
              resolve(stats);
            });
          }
        }
      );
    });
  }

  clearAll() {
    return new Promise((resolve, reject) => {
      this.db.serialize(() => {
        this.db.run('DELETE FROM jobs', (err) => {
          if (err) reject(err);
          else {
            this.db.run('DELETE FROM dlq', (err) => {
              if (err) reject(err);
              else resolve();
            });
          }
        });
      });
    });
  }

  close() {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}

module.exports = Storage;
