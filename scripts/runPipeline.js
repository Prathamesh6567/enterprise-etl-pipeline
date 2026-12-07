/**
 * Command-Line Runner for Enterprise ETL Pipeline
 */
const path = require('node:path');
const pipelineRunner = require('../src/orchestration/pipelineRunner');
const warehouseManager = require('../src/loaders/warehouseSchema');
const dlq = require('../src/validators/deadLetterQueue');

async function main() {
  console.log('\n🚀 Starting Enterprise ETL Pipeline Execution via CLI...\n');

  try {
    const summary = await pipelineRunner.run();

    console.log('\n======================================================');
    console.log('             ETL RUN COMPLETED SUCCESSFULLY           ');
    console.log('======================================================');
    console.log(`Run ID:              ${summary.runId}`);
    console.log(`Execution Time:      ${summary.durationMs} ms`);
    console.log(`Records Processed:   ${summary.recordsProcessed}`);
    console.log(`Records Loaded:      ${summary.recordsLoaded}`);
    console.log(`Records Quarantined: ${summary.recordsQuarantined}`);
    console.log(`Schema Drift:        ${summary.schemaDriftDetected ? 'YES (Detected & Handled)' : 'NONE'}`);
    console.log('------------------------------------------------------');

    // Query Data Warehouse Live Stats
    const db = warehouseManager.getDb();
    const custCount = db.prepare('SELECT COUNT(*) as count FROM dim_customers;').get().count;
    const prodCount = db.prepare('SELECT COUNT(*) as count FROM dim_products;').get().count;
    const dateCount = db.prepare('SELECT COUNT(*) as count FROM dim_date;').get().count;
    const factCount = db.prepare('SELECT COUNT(*) as count FROM fact_orders;').get().count;
    const totalRev = db.prepare('SELECT ROUND(SUM(net_revenue), 2) as rev FROM fact_orders;').get().rev;

    console.log('\n📊 Data Warehouse Current State (Star Schema):');
    console.log(` - dim_customers:        ${custCount} rows`);
    console.log(` - dim_products:         ${prodCount} rows`);
    console.log(` - dim_date:             ${dateCount} rows`);
    console.log(` - fact_orders:          ${factCount} rows`);
    console.log(` - Total Net Revenue:    $${Number(totalRev || 0).toLocaleString()}`);
    console.log('------------------------------------------------------');

    const dlqStats = dlq.getStats();
    console.log(`🛡️  Dead Letter Queue:   ${dlqStats.totalQuarantined} records quarantined in data/quarantine/`);
    console.log('======================================================\n');
  } catch (err) {
    console.error('\n❌ ETL Pipeline Execution Failed:', err.message);
    process.exit(1);
  }
}

main();
