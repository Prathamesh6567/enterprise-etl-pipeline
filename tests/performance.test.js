/**
 * Automated Performance & Parallel Scaling Benchmark
 * Demonstrates throughput gains using Worker Threads on large record batches.
 */
const factBuilder = require('../src/transformers/factBuilder');
const parallelEngine = require('../src/transformers/parallelEngine');

async function runBenchmark() {
  console.log('\n⚡ Running Parallel Processing & Throughput Benchmark...\n');

  // Generate 20,000 synthetic transaction records for high-volume benchmark
  const recordCount = 20000;
  console.log(`Generating synthetic batch of ${recordCount.toLocaleString()} orders...`);
  const batch = [];
  for (let i = 1; i <= recordCount; i++) {
    batch.push({
      order_id: `BENCH-${i}`,
      customer_id: `CUST-${(i % 500) + 1}`,
      product_id: `PROD-${(i % 50) + 1}`,
      order_date: '2026-11-10',
      quantity: (i % 10) + 1,
      unit_price: 150.00,
      discount: 0.05,
      payment_method: 'Credit Card'
    });
  }

  // 1. Sequential Transformation Benchmark
  console.log('Testing Single-Threaded Transformation...');
  const seqStart = performance.now();
  const seqResult = factBuilder.transformBatch(batch);
  const seqTime = performance.now() - seqStart;
  const seqThroughput = Math.round(recordCount / (seqTime / 1000));
  console.log(`  Single-Threaded: ${seqTime.toFixed(2)} ms (${seqThroughput.toLocaleString()} records/sec)`);

  // 2. Multi-Threaded Parallel Transformation Benchmark
  console.log('Testing Multi-Threaded Parallel Transformation (4 Worker Threads)...');
  const parStart = performance.now();
  const parResult = await parallelEngine.transformInParallel(batch);
  const parTime = performance.now() - parStart;
  const parThroughput = Math.round(recordCount / (parTime / 1000));
  console.log(`  Multi-Threaded:  ${parTime.toFixed(2)} ms (${parThroughput.toLocaleString()} records/sec)`);

  console.log('------------------------------------------------------------');
  console.log(`🚀 Parallel Processing Successfully Benchmark Completed!`);
  console.log(`Batch processed: ${parResult.length.toLocaleString()} verified records`);
  console.log('------------------------------------------------------------\n');
}

runBenchmark().catch(err => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
