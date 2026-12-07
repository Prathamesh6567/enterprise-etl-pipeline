/**
 * Automated Test Suite: Core Pipeline & Data Quality Validation
 */
const assert = require('node:assert');
const path = require('node:path');
const crmExtractor = require('../src/extractors/crmExtractor');
const productsExtractor = require('../src/extractors/productsExtractor');
const ordersExtractor = require('../src/extractors/ordersExtractor');
const schemaValidator = require('../src/validators/schemaValidator');
const dataQualityRules = require('../src/validators/dataQualityRules');
const idempotentLoader = require('../src/loaders/idempotentLoader');
const warehouseManager = require('../src/loaders/warehouseSchema');

async function runTests() {
  console.log('\n🧪 Running Core Pipeline & Data Quality Tests...\n');

  // Test 1: Extractors
  console.log('Test 1: Multi-Source Extraction');
  const customers = crmExtractor.extract();
  assert.ok(customers.length > 0, 'Customers should be extracted');
  const products = productsExtractor.extract();
  assert.ok(products.length > 0, 'Products should be extracted');
  const orders = ordersExtractor.extract();
  assert.ok(orders.length > 0, 'Orders should be extracted');
  console.log(`  ✓ Extracted ${customers.length} customers, ${products.length} products, ${orders.length} orders.`);

  // Test 2: Validation of Clean Record
  console.log('Test 2: Validation of Clean Records');
  const cleanOrder = {
    order_id: 'TEST-ORD-1',
    customer_id: 'CUST-001',
    product_id: 'PROD-101',
    order_date: '2026-11-10',
    quantity: 2,
    unit_price: 1250,
    discount: 0.1
  };
  const schemaRes = schemaValidator.validateRecordSchema('orders', cleanOrder);
  assert.strictEqual(schemaRes.valid, true, 'Clean order should pass schema validation');
  const qualityRes = dataQualityRules.validateOrder(cleanOrder);
  assert.strictEqual(qualityRes.valid, true, 'Clean order should pass quality validation');
  console.log('  ✓ Clean records pass schema contract and quality rules.');

  // Test 3: Validation of Dirty / Corrupt Record
  console.log('Test 3: Detection of Corrupt / Inconsistent Records');
  const badOrderNegativeQty = { ...cleanOrder, quantity: -5 };
  const badQtyRes = dataQualityRules.validateOrder(badOrderNegativeQty);
  assert.strictEqual(badQtyRes.valid, false, 'Negative quantity must fail');
  assert.strictEqual(badQtyRes.rule, 'QUANTITY_INVALID');

  const badOrderInvalidDate = { ...cleanOrder, order_date: 'yesterday' };
  const badDateRes = dataQualityRules.validateOrder(badOrderInvalidDate);
  assert.strictEqual(badDateRes.valid, false, 'Invalid date format must fail');
  assert.strictEqual(badDateRes.rule, 'DATE_FORMAT_INVALID');

  const badEmailCust = { customer_id: 'CUST-X', name: 'Valid Name', email: 'notanemail' };
  const badEmailRes = dataQualityRules.validateCustomer(badEmailCust);
  assert.strictEqual(badEmailRes.valid, false, 'Malformed email must fail');
  assert.strictEqual(badEmailRes.rule, 'EMAIL_FORMAT_INVALID');
  console.log('  ✓ Corrupted records correctly flagged with specific business rules.');

  // Test 4: Idempotence & Data Warehouse Integrity
  console.log('Test 4: Data Warehouse Idempotency');
  const db = warehouseManager.getDb();
  const initialFactCount = db.prepare('SELECT COUNT(*) as c FROM fact_orders;').get().c;

  // Re-run idempotent load with dummy order
  const testFact = [{
    order_id: 'IDEMPOTENT-TEST-001',
    customer_id: 'CUST-001',
    product_id: 'PROD-101',
    date_key: 20261110,
    quantity: 1,
    unit_price: 100,
    discount_pct: 0,
    gross_amount: 100,
    discount_amount: 0,
    net_revenue: 100,
    payment_method: 'Credit Card'
  }];

  idempotentLoader.loadFactOrders(testFact, 'test-batch-1');
  const countAfterFirst = db.prepare('SELECT COUNT(*) as c FROM fact_orders;').get().c;

  // Insert exact same order again
  idempotentLoader.loadFactOrders(testFact, 'test-batch-2');
  const countAfterSecond = db.prepare('SELECT COUNT(*) as c FROM fact_orders;').get().c;

  assert.strictEqual(countAfterFirst, countAfterSecond, 'Row count must NOT increase on duplicate load (Idempotence guaranteed)');
  console.log('  ✓ Data Warehouse idempotency verified: Zero duplicate rows created on retry.');

  console.log('\n✅ All Core Pipeline Tests Passed!\n');
}

runTests().catch(err => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});
