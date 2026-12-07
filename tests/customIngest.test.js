/**
 * Automated Test Suite: Custom Data Ingestion & Extraction Portal
 */
const assert = require('node:assert');
const pipelineRunner = require('../src/orchestration/pipelineRunner');
const warehouseManager = require('../src/loaders/warehouseSchema');
const dlq = require('../src/validators/deadLetterQueue');

async function runCustomIngestTests() {
  console.log('\n🧪 Running Custom Data Ingestion & Extraction Tests...\n');

  // Test 1: Ingest Custom Valid Orders
  console.log('Test 1: Ingesting Custom Valid Orders Batch');
  const customOrders = [
    {
      order_id: 'CUSTOM-INGEST-001',
      customer_id: 'CUST-001',
      product_id: 'PROD-101',
      order_date: '2026-11-18',
      quantity: 5,
      unit_price: 1250.00,
      discount: 0.10,
      payment_method: 'Credit Card'
    },
    {
      order_id: 'CUSTOM-INGEST-002',
      customer_id: 'CUST-004',
      product_id: 'PROD-104',
      order_date: '2026-11-18',
      quantity: 2,
      unit_price: 450.00,
      discount: 0.05,
      payment_method: 'Bank Transfer'
    }
  ];

  const summary1 = await pipelineRunner.run({
    customData: {
      sourceType: 'orders',
      records: customOrders
    }
  });

  assert.strictEqual(summary1.status, 'SUCCESS');
  assert.strictEqual(summary1.recordsProcessed, 2);
  assert.strictEqual(summary1.recordsLoaded, 2);
  assert.strictEqual(summary1.recordsQuarantined, 0);
  console.log(`  ✓ Extracted and loaded ${summary1.recordsLoaded} custom orders into fact_orders.`);

  // Test 2: Ingest Custom Corrupt Order (Negative Price & Bad Date)
  console.log('Test 2: Ingesting Custom Corrupt Records (DLQ Isolation)');
  const corruptBatch = [
    {
      order_id: 'CUSTOM-BAD-001',
      customer_id: 'CUST-002',
      product_id: 'PROD-102',
      order_date: 'bad-date-format',
      quantity: -10,
      unit_price: -50.00
    }
  ];

  const initialQuarantineCount = dlq.getStats().totalQuarantined;

  const summary2 = await pipelineRunner.run({
    customData: {
      sourceType: 'orders',
      records: corruptBatch
    }
  });

  assert.strictEqual(summary2.recordsProcessed, 1);
  assert.strictEqual(summary2.recordsQuarantined, 1);
  assert.strictEqual(summary2.recordsLoaded, 0);
  const finalQuarantineCount = dlq.getStats().totalQuarantined;
  assert.strictEqual(finalQuarantineCount, initialQuarantineCount + 1);
  console.log(`  ✓ Corrupted custom record caught and quarantined to DLQ without crashing.`);

  // Test 3: Ingest Custom Customers
  console.log('Test 3: Ingesting Custom Customer Records');
  const customCust = [
    {
      customer_id: 'CUST-CUSTOM-99',
      name: 'Example Technologies',
      email: 'billing@example.com',
      country: 'USA',
      tier: 'Platinum',
      loyalty_points: 5000,
      created_at: '2026-11-18'
    }
  ];

  const summary3 = await pipelineRunner.run({
    customData: {
      sourceType: 'customers',
      records: customCust
    }
  });

  assert.strictEqual(summary3.recordsLoaded, 1);
  const db = warehouseManager.getDb();
  const foundCust = db.prepare('SELECT * FROM dim_customers WHERE customer_id = ?;').get('CUST-CUSTOM-99');
  assert.ok(foundCust, 'Custom customer must exist in dim_customers');
  assert.strictEqual(foundCust.name, 'OpenAI Technologies');
  console.log(`  ✓ Custom customer successfully extracted and upserted into dim_customers.`);

  console.log('\n✅ All Custom Ingestion Tests Passed Successfully!\n');
}

runCustomIngestTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
