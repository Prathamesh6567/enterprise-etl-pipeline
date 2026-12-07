/**
 * Automated Test Suite: Schema Drift Detection & Safe Evolution
 */
const assert = require('node:assert');
const schemaValidator = require('../src/validators/schemaValidator');
const dlq = require('../src/validators/deadLetterQueue');

function runSchemaDriftTests() {
  console.log('\n🧪 Running Schema Drift & Evolution Tests...\n');

  // Test 1: Baseline Record (No Drift)
  console.log('Test 1: Baseline Contract Compliance');
  const standardRecord = {
    order_id: 'ORD-TEST-STD',
    customer_id: 'CUST-001',
    product_id: 'PROD-101',
    order_date: '2026-11-10',
    quantity: 1,
    unit_price: 1250,
    discount: 0,
    payment_method: 'Credit Card'
  };
  const standardDrift = schemaValidator.inspectSchemaDrift('orders', standardRecord);
  assert.strictEqual(standardDrift.hasDrift, false, 'Standard record should not trigger drift');
  console.log('  ✓ Standard record matches contract v1.0.');

  // Test 2: Upstream Schema Drift (New Columns)
  console.log('Test 2: Detection of Upstream Schema Drift');
  const driftedRecord = {
    ...standardRecord,
    order_id: 'ORD-DRIFT-TEST',
    affiliate_partner_id: 'AFFIL-999',
    custom_tax_code: 'VAT-UK-2026',
    crypto_wallet_hash: '0xabc123'
  };
  const driftCheck = schemaValidator.inspectSchemaDrift('orders', driftedRecord);
  assert.strictEqual(driftCheck.hasDrift, true, 'Drifted record must trigger drift alert');
  assert.ok(driftCheck.newUnknownFields.includes('affiliate_partner_id'));
  assert.ok(driftCheck.newUnknownFields.includes('custom_tax_code'));
  assert.ok(driftCheck.newUnknownFields.includes('crypto_wallet_hash'));
  console.log(`  ✓ Successfully detected ${driftCheck.newUnknownFields.length} new unannounced fields: [${driftCheck.newUnknownFields.join(', ')}]`);

  // Test 3: Dead Letter Queue (DLQ) Quarantine on Schema Contract Breach
  console.log('Test 3: DLQ Isolation on Broken Schema Contract');
  const brokenRecord = {
    // Missing required 'customer_id' and 'order_date'
    order_id: 'ORD-BROKEN-01',
    product_id: 'PROD-101',
    quantity: 1
  };
  const validationRes = schemaValidator.validateRecordSchema('orders', brokenRecord);
  assert.strictEqual(validationRes.valid, false, 'Broken contract must fail validation');

  const dlqEntry = dlq.quarantineRecord(
    'orders',
    brokenRecord,
    validationRes.error,
    validationRes.rule,
    'test-run-drift'
  );
  assert.ok(dlqEntry.dlqId.startsWith('DLQ-'), 'DLQ record must have a unique ID');
  assert.strictEqual(dlqEntry.reason, "Missing required field: 'customer_id'");
  console.log(`  ✓ Bad record quarantined to DLQ ID ${dlqEntry.dlqId} without crashing pipeline.`);

  console.log('\n✅ All Schema Drift Tests Passed!\n');
}

runSchemaDriftTests();
