/**
 * Metrics Collector for Pipeline Observability
 * Tracks runtimes, throughput, data quality scores, and historical trends.
 */
const fs = require('node:fs');
const config = require('../config');

class MetricsCollector {
  constructor() {
    this.storePath = config.paths.metricsStore;
    this.metrics = this.loadMetrics();
  }

  loadMetrics() {
    if (fs.existsSync(this.storePath)) {
      try {
        const raw = fs.readFileSync(this.storePath, 'utf-8');
        return JSON.parse(raw);
      } catch {
        // Fallback to initial
      }
    }
    return {
      summary: {
        totalRuns: 0,
        successfulRuns: 0,
        failedRuns: 0,
        totalRecordsProcessed: 0,
        totalRecordsLoaded: 0,
        totalRecordsQuarantined: 0,
        lastRunTimestamp: null,
        lastRunDurationMs: 0,
        overallDataQualityScore: 100
      },
      history: []
    };
  }

  saveMetrics() {
    try {
      if (!fs.existsSync(config.paths.logsDir)) {
        fs.mkdirSync(config.paths.logsDir, { recursive: true });
      }
      fs.writeFileSync(this.storePath, JSON.stringify(this.metrics, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save metrics store:', err.message);
    }
  }

  recordRun(runSummary) {
    const s = this.metrics.summary;
    s.totalRuns += 1;
    if (runSummary.status === 'SUCCESS') {
      s.successfulRuns += 1;
    } else {
      s.failedRuns += 1;
    }

    s.totalRecordsProcessed += runSummary.recordsProcessed || 0;
    s.totalRecordsLoaded += runSummary.recordsLoaded || 0;
    s.totalRecordsQuarantined += runSummary.recordsQuarantined || 0;
    s.lastRunTimestamp = runSummary.timestamp || new Date().toISOString();
    s.lastRunDurationMs = runSummary.durationMs || 0;

    if (s.totalRecordsProcessed > 0) {
      s.overallDataQualityScore = parseFloat(
        (((s.totalRecordsProcessed - s.totalRecordsQuarantined) / s.totalRecordsProcessed) * 100).toFixed(2)
      );
    }

    // Add to history (keep latest 50 runs)
    this.metrics.history.push({
      runId: runSummary.runId,
      timestamp: runSummary.timestamp,
      status: runSummary.status,
      durationMs: runSummary.durationMs,
      recordsProcessed: runSummary.recordsProcessed,
      recordsLoaded: runSummary.recordsLoaded,
      recordsQuarantined: runSummary.recordsQuarantined,
      throughputRps: runSummary.durationMs > 0
        ? Math.round((runSummary.recordsProcessed / (runSummary.durationMs / 1000)))
        : 0,
      qualityScore: runSummary.recordsProcessed > 0
        ? parseFloat((((runSummary.recordsProcessed - runSummary.recordsQuarantined) / runSummary.recordsProcessed) * 100).toFixed(1))
        : 100,
      schemaDriftDetected: !!runSummary.schemaDriftDetected
    });

    if (this.metrics.history.length > 50) {
      this.metrics.history.shift();
    }

    this.saveMetrics();
  }

  getSnapshot() {
    return {
      ...this.metrics.summary,
      recentHistory: [...this.metrics.history].reverse().slice(0, 20)
    };
  }

  getFullHistory() {
    return this.metrics.history;
  }
}

module.exports = new MetricsCollector();
