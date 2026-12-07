/**
 * Structured Logger for Enterprise ETL Pipeline
 * Emits JSON logs to disk and formatted messages to console.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

// Ensure log directories exist
if (!fs.existsSync(config.paths.logsDir)) {
  fs.mkdirSync(config.paths.logsDir, { recursive: true });
}

class Logger {
  constructor(moduleName = 'ETL') {
    this.moduleName = moduleName;
    this.logFile = config.paths.pipelineLog;
  }

  formatEntry(level, message, meta = {}) {
    return {
      timestamp: new Date().toISOString(),
      level,
      module: this.moduleName,
      message,
      ...meta
    };
  }

  write(level, message, meta = {}) {
    const entry = this.formatEntry(level, message, meta);
    const line = JSON.stringify(entry) + '\n';

    try {
      fs.appendFileSync(this.logFile, line, 'utf-8');
    } catch (err) {
      console.error('Failed to write log file:', err.message);
    }

    const color = {
      INFO: '\x1b[36m',    // Cyan
      WARN: '\x1b[33m',    // Yellow
      ERROR: '\x1b[31m',   // Red
      SUCCESS: '\x1b[32m'  // Green
    }[level] || '\x1b[0m';
    const reset = '\x1b[0m';

    const stageTag = meta.stage ? `[${meta.stage}]` : '';
    const runTag = meta.runId ? `[run:${meta.runId.substring(0, 8)}]` : '';
    console.log(`${color}[${entry.timestamp}] [${level}]${reset} [${this.moduleName}]${stageTag}${runTag} ${message}`);
  }

  info(message, meta) {
    this.write('INFO', message, meta);
  }

  warn(message, meta) {
    this.write('WARN', message, meta);
  }

  error(message, meta) {
    this.write('ERROR', message, meta);
  }

  success(message, meta) {
    this.write('SUCCESS', message, meta);
  }

  getRecentLogs(limit = 100) {
    if (!fs.existsSync(this.logFile)) return [];
    try {
      const content = fs.readFileSync(this.logFile, 'utf-8');
      const lines = content.trim().split('\n').filter(Boolean);
      return lines
        .slice(-limit)
        .map(line => {
          try {
            return JSON.parse(line);
          } catch {
            return { message: line };
          }
        })
        .reverse();
    } catch {
      return [];
    }
  }
}

module.exports = Logger;
