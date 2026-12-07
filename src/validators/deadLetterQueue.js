/**
 * Dead Letter Queue (DLQ) & Quarantine Management
 * Isolates and audits bad records so the main ETL pipeline runs smoothly without corrupting the warehouse.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const Logger = require('../monitoring/logger');

const logger = new Logger('DeadLetterQueue');

class DeadLetterQueue {
  constructor() {
    this.quarantineFile = config.paths.quarantineLog;
    this.ensureDir();
  }

  ensureDir() {
    if (!fs.existsSync(config.paths.quarantineDir)) {
      fs.mkdirSync(config.paths.quarantineDir, { recursive: true });
    }
  }

  quarantineRecord(source, rawRecord, reason, violatedRule, runId) {
    const entry = {
      dlqId: 'DLQ-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      timestamp: new Date().toISOString(),
      runId: runId || 'manual',
      source,
      reason,
      violatedRule,
      rawRecord
    };

    try {
      fs.appendFileSync(this.quarantineFile, JSON.stringify(entry) + '\n', 'utf-8');
      logger.warn(`Record quarantined from '${source}': ${reason}`, {
        stage: 'VALIDATION',
        runId,
        violatedRule
      });
    } catch (err) {
      logger.error('Failed to write to DLQ: ' + err.message);
    }

    return entry;
  }

  getQuarantinedRecords(limit = 100) {
    if (!fs.existsSync(this.quarantineFile)) return [];
    try {
      const content = fs.readFileSync(this.quarantineFile, 'utf-8');
      return content
        .trim()
        .split('\n')
        .filter(Boolean)
        .map(line => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .reverse()
        .slice(0, limit);
    } catch {
      return [];
    }
  }

  getStats() {
    const records = this.getQuarantinedRecords(1000);
    const bySource = {};
    const byReason = {};

    records.forEach(r => {
      bySource[r.source] = (bySource[r.source] || 0) + 1;
      byReason[r.violatedRule] = (byReason[r.violatedRule] || 0) + 1;
    });

    return {
      totalQuarantined: records.length,
      bySource,
      byReason
    };
  }

  clear() {
    try {
      if (fs.existsSync(this.quarantineFile)) {
        fs.writeFileSync(this.quarantineFile, '', 'utf-8');
      }
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = new DeadLetterQueue();
