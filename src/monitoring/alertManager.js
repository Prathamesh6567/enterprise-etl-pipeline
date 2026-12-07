/**
 * Proactive Alert Manager
 * Detects pipeline anomalies, SLA breaches, schema violations, and sends alerts.
 */
const fs = require('node:fs');
const config = require('../config');
const Logger = require('./logger');

const logger = new Logger('AlertManager');

class AlertManager {
  constructor() {
    this.alertsFile = config.paths.alertsLog;
    this.activeAlerts = [];
    this.ensureAlertStore();
  }

  ensureAlertStore() {
    if (!fs.existsSync(config.paths.logsDir)) {
      fs.mkdirSync(config.paths.logsDir, { recursive: true });
    }
  }

  trigger(severity, code, title, details = {}) {
    const alert = {
      id: 'ALT-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
      severity, // 'INFO', 'WARNING', 'CRITICAL'
      code,
      title,
      details,
      acknowledged: false
    };

    this.activeAlerts.unshift(alert);
    if (this.activeAlerts.length > 200) this.activeAlerts.pop();

    try {
      fs.appendFileSync(this.alertsFile, JSON.stringify(alert) + '\n', 'utf-8');
    } catch (err) {
      logger.error('Failed to persist alert: ' + err.message);
    }

    if (severity === 'CRITICAL') {
      logger.error(`🚨 [CRITICAL ALERT] ${code}: ${title}`, { details });
    } else if (severity === 'WARNING') {
      logger.warn(`⚠️ [WARNING ALERT] ${code}: ${title}`, { details });
    } else {
      logger.info(`ℹ️ [NOTICE] ${code}: ${title}`, { details });
    }

    return alert;
  }

  checkBatchMetrics(metrics) {
    // 1. Check quarantine rate threshold
    if (metrics.recordsProcessed > 0) {
      const quarantinePct = (metrics.quarantined / metrics.recordsProcessed) * 100;
      if (quarantinePct > config.thresholds.maxQuarantinePercentage) {
        this.trigger(
          'CRITICAL',
          'HIGH_QUARANTINE_RATE',
          `Quarantine rate reached ${quarantinePct.toFixed(1)}% (Threshold: ${config.thresholds.maxQuarantinePercentage}%)`,
          { quarantinePct, quarantined: metrics.quarantined, total: metrics.recordsProcessed }
        );
      }
    }

    // 2. Check SLA duration threshold
    if (metrics.durationMs > config.thresholds.maxExecutionTimeMs) {
      this.trigger(
        'WARNING',
        'SLA_BREACH',
        `Pipeline run took ${metrics.durationMs}ms exceeding SLA of ${config.thresholds.maxExecutionTimeMs}ms`,
        { durationMs: metrics.durationMs, runId: metrics.runId }
      );
    }

    // 3. Schema drift detection alert
    if (metrics.schemaDriftDetected) {
      this.trigger(
        'WARNING',
        'SCHEMA_DRIFT_DETECTED',
        `Upstream schema drift detected on source '${metrics.driftSource}' (Version: ${metrics.driftVersion})`,
        metrics.driftDetails
      );
    }
  }

  getRecentAlerts(limit = 50) {
    if (!fs.existsSync(this.alertsFile)) return [];
    try {
      const content = fs.readFileSync(this.alertsFile, 'utf-8');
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
}

module.exports = new AlertManager();
