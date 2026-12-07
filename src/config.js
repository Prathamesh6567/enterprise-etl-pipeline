/**
 * Central Configuration for Enterprise ETL Pipeline
 */
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

module.exports = {
  rootDir: ROOT_DIR,
  paths: {
    raw: path.join(DATA_DIR, 'raw'),
    uploads: path.join(DATA_DIR, 'uploads'),
    sampleUploads: path.join(DATA_DIR, 'sample_uploads'),
    sampleDrift: path.join(DATA_DIR, 'sample_drift'),
    warehouseDir: path.join(DATA_DIR, 'warehouse'),
    warehouseDb: path.join(DATA_DIR, 'warehouse', 'enterprise_dw.sqlite'),
    quarantineDir: path.join(DATA_DIR, 'quarantine'),
    quarantineLog: path.join(DATA_DIR, 'quarantine', 'dlq_records.jsonl'),
    logsDir: path.join(ROOT_DIR, 'logs'),
    pipelineLog: path.join(ROOT_DIR, 'logs', 'pipeline.log'),
    alertsLog: path.join(ROOT_DIR, 'logs', 'alerts.log'),
    metricsStore: path.join(ROOT_DIR, 'logs', 'metrics.json')
  },
  pipeline: {
    batchSize: 500,
    parallelWorkers: 4,
    maxRetries: 3,
    retryDelayMs: 1500,
    backoffFactor: 2
  },
  thresholds: {
    maxQuarantinePercentage: 5.0, // Alert if > 5% records quarantined
    maxExecutionTimeMs: 15000,    // SLA alert if batch takes > 15s
    minRecordVolume: 10           // Alert if incoming data is unexpectedly low
  },
  scheduler: {
    defaultIntervalSeconds: 60,
    autoStart: false
  },
  dashboard: {
    port: 3000,
    host: '127.0.0.1'
  }
};
