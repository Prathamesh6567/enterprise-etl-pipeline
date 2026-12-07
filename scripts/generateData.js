/**
 * Enterprise Synthetic Data Generator
 * Creates realistic, high-volume enterprise datasets including intentional anomalies and schema drift samples.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../src/config');

// Ensure directories
[config.paths.raw, config.paths.sampleDrift].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const COUNTRIES = ['USA', 'UK', 'Germany', 'Canada', 'Australia', 'Japan', 'Singapore', 'India'];
const CATEGORIES = ['Electronics', 'Software', 'Cloud Services', 'Accessories', 'Networking', 'Storage'];
const PAYMENT_METHODS = ['Credit Card', 'Bank Transfer', 'PayPal', 'Invoice'];

// 1. Generate Customers
const customers = [
  { customer_id: 'CUST-001', name: 'Acme Corporation', email: 'customer001@example.com', country: 'USA', tier: 'Platinum', loyalty_points: 1540, created_at: '2025-01-15' },
  { customer_id: 'CUST-002', name: 'Globex Logistics', email: 'customer002@example.com', country: 'UK', tier: 'Gold', loyalty_points: 820, created_at: '2025-02-10' },
  { customer_id: 'CUST-003', name: 'Soylent Health', email: 'customer003@example.com', country: 'Germany', tier: 'Silver', loyalty_points: 340, created_at: '2025-03-01' },
  { customer_id: 'CUST-004', name: 'Initech Systems', email: 'customer004@example.com', country: 'USA', tier: 'Platinum', loyalty_points: 2100, created_at: '2025-01-20' },
  { customer_id: 'CUST-005', name: 'Umbrella Pharma', email: 'customer005@example.com', country: 'Japan', tier: 'Gold', loyalty_points: 950, created_at: '2025-04-12' },
  { customer_id: 'CUST-006', name: 'Stark Energy', email: 'customer006@example.com', country: 'USA', tier: 'Platinum', loyalty_points: 5400, created_at: '2025-01-05' },
  { customer_id: 'CUST-007', name: 'Wayne Enterprises', email: 'customer007@example.com', country: 'USA', tier: 'Platinum', loyalty_points: 4900, created_at: '2025-01-08' },
  { customer_id: 'CUST-008', name: 'Cyberdyne AI', email: 'customer008@example.com', country: 'Singapore', tier: 'Silver', loyalty_points: 410, created_at: '2025-05-18' },
  { customer_id: 'CUST-009', name: 'Massive Dynamic', email: 'customer009@example.com', country: 'Canada', tier: 'Gold', loyalty_points: 790, created_at: '2025-02-28' },
  { customer_id: 'CUST-010', name: 'Hooli Cloud', email: 'customer010@example.com', country: 'USA', tier: 'Silver', loyalty_points: 280, created_at: '2025-06-01' },
  
  // INTENTIONAL DIRTY CUSTOMERS (To test DLQ quarantine)
  { customer_id: 'CUST-ERR-1', name: 'X', email: 'corrupt-email-no-domain', country: 'USA', loyalty_points: 50, created_at: '2025-06-10' },
  { customer_id: 'CUST-ERR-2', name: 'Negative Points Corp', email: 'customer-error@example.com', country: 'USA', loyalty_points: -500, created_at: '2025-06-11' }
];

// 2. Generate Products
const products = [
  { product_id: 'PROD-101', product_name: 'Enterprise Cloud Server v4', category: 'Cloud Services', unit_price: 1250.00, stock_quantity: 45, created_at: '2025-01-01' },
  { product_id: 'PROD-102', product_name: 'AI Analytics Suite License', category: 'Software', unit_price: 850.00, stock_quantity: 999, created_at: '2025-01-01' },
  { product_id: 'PROD-103', product_name: 'Managed Kubernetes Cluster', category: 'Cloud Services', unit_price: 600.00, stock_quantity: 120, created_at: '2025-01-10' },
  { product_id: 'PROD-104', product_name: 'High-Throughput Switch 48-Port', category: 'Networking', unit_price: 450.00, stock_quantity: 60, created_at: '2025-02-01' },
  { product_id: 'PROD-105', product_name: 'NVMe SAN Array 32TB', category: 'Storage', unit_price: 2400.00, stock_quantity: 25, created_at: '2025-01-15' },
  { product_id: 'PROD-106', product_name: 'Developer Workstation 64GB', category: 'Electronics', unit_price: 1800.00, stock_quantity: 40, created_at: '2025-01-20' },
  { product_id: 'PROD-107', product_name: 'Zero-Trust Security Gateway', category: 'Software', unit_price: 320.00, stock_quantity: 300, created_at: '2025-03-01' },
  { product_id: 'PROD-108', product_name: 'Fiber Optic Transceiver 100G', category: 'Networking', unit_price: 180.00, stock_quantity: 250, created_at: '2025-03-15' },
  
  // INTENTIONAL DIRTY PRODUCTS
  { product_id: 'PROD-ERR-1', product_name: 'Free Glitched Item', category: 'Software', unit_price: -99.00, stock_quantity: 10, created_at: '2025-03-20' }
];

// 3. Generate 1,200 Orders
const orders = [];
const validCustomerIds = customers.filter(c => !c.customer_id.includes('ERR')).map(c => c.customer_id);
const validProductCatalog = products.filter(p => !p.product_id.includes('ERR'));

// Generate dates across recent 60 days
const baseTime = new Date('2026-11-10T12:00:00Z').getTime();

for (let i = 1; i <= 1200; i++) {
  const custId = validCustomerIds[i % validCustomerIds.length];
  const prod = validProductCatalog[i % validProductCatalog.length];
  const daysAgo = (i % 60);
  const orderDate = new Date(baseTime - daysAgo * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const qty = (i % 8) + 1;
  const discount = (i % 5 === 0) ? 0.15 : (i % 10 === 0 ? 0.25 : 0.0);
  const paymentMethod = PAYMENT_METHODS[i % PAYMENT_METHODS.length];

  orders.push({
    order_id: `ORD-2026-${String(i).padStart(5, '0')}`,
    customer_id: custId,
    product_id: prod.product_id,
    order_date: orderDate,
    quantity: qty,
    unit_price: prod.unit_price,
    discount: discount,
    payment_method: paymentMethod
  });
}

// INTENTIONAL DIRTY ORDERS TO DEMONSTRATE DLQ
orders.push(
  { order_id: 'ORD-ERR-001', customer_id: 'CUST-001', product_id: 'PROD-101', order_date: 'invalid-date', quantity: 2, unit_price: 1250, discount: 0 },
  { order_id: 'ORD-ERR-002', customer_id: 'CUST-002', product_id: 'PROD-102', order_date: '2026-11-05', quantity: -3, unit_price: 850, discount: 0 },
  { order_id: 'ORD-ERR-003', customer_id: 'CUST-003', product_id: 'PROD-103', order_date: '2026-11-06', quantity: 1, unit_price: 600, discount: 1.50 }, // Invalid discount > 1.0
  { order_id: 'ORD-ERR-004', customer_id: '', product_id: 'PROD-104', order_date: '2026-11-07', quantity: 1, unit_price: 450, discount: 0 } // Missing customer_id
);

// 4. Sample Upstream Batch with SCHEMA DRIFT
const driftOrders = [
  {
    order_id: 'ORD-DRIFT-001',
    customer_id: 'CUST-001',
    product_id: 'PROD-101',
    order_date: '2026-11-10',
    quantity: 5,
    unit_price: 1250.00,
    discount: 0.10,
    payment_method: 'Crypto',
    // NEW UNANNOUNCED UPSTREAM FIELDS (DRIFT)
    affiliate_partner_id: 'AFFIL-NINJA-99',
    custom_tax_code: 'VAT-EU-2026',
    crypto_wallet_hash: '0x71C...4f98'
  },
  {
    order_id: 'ORD-DRIFT-002',
    customer_id: 'CUST-004',
    product_id: 'PROD-105',
    order_date: '2026-11-10',
    quantity: 2,
    unit_price: 2400.00,
    discount: 0.05,
    payment_method: 'Credit Card',
    affiliate_partner_id: 'AFFIL-DIRECT-01',
    custom_tax_code: 'STATE-CA-08'
  }
];

// -------------------------------------------------------------
// Convert Customers to CSV Format (Enterprise CRM Export)
// -------------------------------------------------------------
const customerHeaders = ['customer_id', 'name', 'email', 'country', 'tier', 'loyalty_points', 'created_at'];
const customerCsv = [
  customerHeaders.join(','),
  ...customers.map(c => customerHeaders.map(h => c[h] !== undefined ? c[h] : '').join(','))
].join('\n');

// -------------------------------------------------------------
// Convert Products to XML Format (Enterprise Product ERP Feed)
// -------------------------------------------------------------
const productXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<products>',
  ...products.map(p => `  <product>
    <product_id>${p.product_id}</product_id>
    <product_name>${p.product_name}</product_name>
    <category>${p.category}</category>
    <unit_price>${p.unit_price}</unit_price>
    <stock_quantity>${p.stock_quantity}</stock_quantity>
    <created_at>${p.created_at}</created_at>
  </product>`),
  '</products>'
].join('\n');

// Write Multi-Format Source Files
fs.writeFileSync(path.join(config.paths.raw, 'customers.csv'), customerCsv, 'utf-8');
fs.writeFileSync(path.join(config.paths.raw, 'customers.json'), JSON.stringify(customers, null, 2), 'utf-8');

fs.writeFileSync(path.join(config.paths.raw, 'products.xml'), productXml, 'utf-8');
fs.writeFileSync(path.join(config.paths.raw, 'products.json'), JSON.stringify(products, null, 2), 'utf-8');

fs.writeFileSync(path.join(config.paths.raw, 'orders.json'), JSON.stringify(orders, null, 2), 'utf-8');
fs.writeFileSync(path.join(config.paths.sampleDrift, 'orders_drift_batch.json'), JSON.stringify(driftOrders, null, 2), 'utf-8');

console.log('✅ Multi-Format Synthetic Enterprise Data Generated:');
console.log(` - Source 1 [CRM]:         customers.csv  (${customers.length} records, CSV format)`);
console.log(` - Source 2 [ERP Catalog]: products.xml   (${products.length} records, XML format)`);
console.log(` - Source 3 [Orders POS]:  orders.json     (${orders.length} records, JSON format)`);
console.log(` - Drift Batch:            orders_drift_batch.json (JSON format)`);
