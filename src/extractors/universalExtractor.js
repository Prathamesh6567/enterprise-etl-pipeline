/**
 * Universal Data Extractor & Schema Normalizer
 * Ingests user-uploaded datasets in CSV, TSV, JSON, or JSONL formats.
 * Automatically normalizes field headers, handles dirty source strings,
 * and splits unified e-commerce/retail files into relational entities.
 */
const fs = require('node:fs');
const path = require('node:path');
const Logger = require('../monitoring/logger');

const logger = new Logger('UniversalExtractor');

// Canonical Field Aliases Mapping (Case-insensitive lookup)
const FIELD_ALIASES = {
  // Orders
  order_id: ['order_id', 'orderid', 'order_no', 'orderno', 'invoiceno', 'invoice_no', 'invoice', 'transaction_id', 'trans_id', 'id'],
  customer_id: ['customer_id', 'customerid', 'cust_id', 'custid', 'client_id', 'clientid', 'user_id', 'userid'],
  product_id: ['product_id', 'productid', 'prod_id', 'item_id', 'itemid', 'sku', 'stockcode', 'stock_code', 'code'],
  order_date: ['order_date', 'orderdate', 'date', 'invoicedate', 'invoice_date', 'timestamp', 'transaction_date', 'created_at'],
  quantity: ['quantity', 'qty', 'count', 'units', 'volume'],
  unit_price: ['unit_price', 'unitprice', 'price', 'rate', 'cost', 'amount', 'item_price'],
  discount: ['discount', 'discount_pct', 'discount_rate', 'disc', 'markdown'],
  payment_method: ['payment_method', 'paymentmethod', 'payment_type', 'payment', 'method', 'pay_type'],

  // Customers
  customer_name: ['name', 'customer_name', 'customername', 'client_name', 'account_name', 'full_name', 'company'],
  email: ['email', 'email_address', 'mail', 'contact_email'],
  country: ['country', 'nation', 'region', 'state', 'location'],
  tier: ['tier', 'customer_tier', 'membership', 'level', 'status'],
  loyalty_points: ['loyalty_points', 'loyaltypoints', 'points', 'rewards', 'score'],

  // Products
  product_name: ['product_name', 'productname', 'item_name', 'name', 'title', 'description', 'prod_name'],
  category: ['category', 'category_name', 'department', 'dept', 'group', 'product_category'],
  stock_quantity: ['stock_quantity', 'stock', 'inventory', 'quantity_available', 'available_stock']
};

class UniversalExtractor {
  /**
   * Parse raw text string (CSV, TSV, JSON, or JSONL)
   * @param {string} rawContent
   * @param {object} options
   * @returns {{ format: string, totalRows: number, records: Array<object>, headers: Array<string> }}
   */
  parseContent(rawContent, options = {}) {
    if (!rawContent || typeof rawContent !== 'string') {
      return { format: 'empty', totalRows: 0, records: [], headers: [] };
    }

    const trimmed = rawContent.replace(/^\uFEFF/, '').trim();
    if (!trimmed) {
      return { format: 'empty', totalRows: 0, records: [], headers: [] };
    }

    // Try parsing as JSON first
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        let records = [];
        if (Array.isArray(parsed)) {
          records = parsed;
        } else if (Array.isArray(parsed.orders)) {
          records = parsed.orders;
        } else if (Array.isArray(parsed.records)) {
          records = parsed.records;
        } else if (Array.isArray(parsed.data)) {
          records = parsed.data;
        } else {
          records = [parsed];
        }

        const headers = records.length > 0 ? Object.keys(records[0]) : [];
        return {
          format: 'json',
          totalRows: records.length,
          records,
          headers
        };
      } catch (jsonErr) {
        // Not valid standard JSON, check if NDJSON / JSONL
        const lines = trimmed.split(/\r?\n/).filter(l => l.trim().length > 0);
        const jsonlRecords = [];
        let isJsonl = false;
        for (const line of lines) {
          try {
            const obj = JSON.parse(line.trim());
            jsonlRecords.push(obj);
            isJsonl = true;
          } catch (e) {
            isJsonl = false;
            break;
          }
        }
        if (isJsonl && jsonlRecords.length > 0) {
          return {
            format: 'jsonl',
            totalRows: jsonlRecords.length,
            records: jsonlRecords,
            headers: Object.keys(jsonlRecords[0])
          };
        }
      }
    }

    // Parse as CSV / Delimited Text
    return this.parseDelimited(trimmed, options);
  }

  /**
   * Robust CSV/TSV parser supporting quotes and escaped delimiters
   */
  parseDelimited(text, options = {}) {
    // Detect delimiter: comma, semicolon, tab, pipe
    const firstLine = text.split(/\r?\n/)[0] || '';
    let delimiter = ',';
    if (options.delimiter) {
      delimiter = options.delimiter;
    } else {
      const counts = {
        ',': (firstLine.match(/,/g) || []).length,
        ';': (firstLine.match(/;/g) || []).length,
        '\t': (firstLine.match(/\t/g) || []).length,
        '|': (firstLine.match(/\|/g) || []).length
      };
      delimiter = Object.keys(counts).reduce((a, b) => counts[a] >= counts[b] ? a : b);
      if (counts[delimiter] === 0) delimiter = ',';
    }

    const rows = this.tokenizeCsv(text, delimiter);
    if (rows.length < 2) {
      return { format: 'csv', totalRows: 0, records: [], headers: rows[0] || [] };
    }

    const rawHeaders = rows[0].map(h => h.trim());
    const records = [];

    for (let i = 1; i < rows.length; i++) {
      const values = rows[i];
      if (values.length === 1 && values[0].trim() === '') continue; // Skip blank line

      const rowObj = {};
      for (let j = 0; j < rawHeaders.length; j++) {
        const header = rawHeaders[j];
        if (!header) continue;
        let val = values[j] !== undefined ? values[j].trim() : '';

        // Auto-type numbers if clean number string
        if (val !== '' && !isNaN(val) && !isNaN(parseFloat(val))) {
          // If leading zero on ID or string like "00123", keep string
          if (val.length > 1 && val.startsWith('0') && !val.includes('.')) {
            rowObj[header] = val;
          } else {
            rowObj[header] = parseFloat(val);
          }
        } else {
          rowObj[header] = val;
        }
      }
      records.push(rowObj);
    }

    return {
      format: delimiter === '\t' ? 'tsv' : 'csv',
      totalRows: records.length,
      records,
      headers: rawHeaders
    };
  }

  /**
   * Fast CSV tokenizer respecting RFC 4180 quotes and escaped characters
   */
  tokenizeCsv(text, delimiter = ',') {
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let insideQuotes = false;
    let i = 0;
    const len = text.length;

    while (i < len) {
      const char = text[i];
      const nextChar = i + 1 < len ? text[i + 1] : '';

      if (char === '"') {
        if (insideQuotes && nextChar === '"') {
          // Escaped quote: "" -> "
          currentField += '"';
          i += 2;
          continue;
        }
        insideQuotes = !insideQuotes;
        i++;
        continue;
      }

      if (!insideQuotes && char === delimiter) {
        currentRow.push(currentField);
        currentField = '';
        i++;
        continue;
      }

      if (!insideQuotes && (char === '\r' || char === '\n')) {
        if (char === '\r' && nextChar === '\n') {
          i++;
        }
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
        continue;
      }

      currentField += char;
      i++;
    }

    if (currentField !== '' || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows;
  }

  /**
   * Find matching canonical header from raw header name
   */
  findCanonicalField(rawHeader) {
    const clean = rawHeader.toLowerCase().replace(/[\s\-_.]/g, '');
    for (const [canonical, aliases] of Object.entries(FIELD_ALIASES)) {
      for (const alias of aliases) {
        const cleanAlias = alias.toLowerCase().replace(/[\s\-_.]/g, '');
        if (clean === cleanAlias) {
          return canonical;
        }
      }
    }
    return rawHeader;
  }

  /**
   * Detect dataset type: 'orders' | 'customers' | 'products' | 'unified'
   */
  detectDatasetType(records, headers) {
    if (!records || records.length === 0) return 'orders';

    const normalizedHeaders = new Set(headers.map(h => this.findCanonicalField(h)));

    const hasOrderFields = normalizedHeaders.has('order_id') || normalizedHeaders.has('quantity') || normalizedHeaders.has('unit_price') || normalizedHeaders.has('order_date');
    const hasCustomerFields = normalizedHeaders.has('customer_name') || normalizedHeaders.has('email') || normalizedHeaders.has('country') || normalizedHeaders.has('loyalty_points');
    const hasProductFields = normalizedHeaders.has('product_name') || normalizedHeaders.has('category') || normalizedHeaders.has('stock_quantity');

    // If it has order fields and customer/product details, it's a unified sales export
    if (hasOrderFields && (hasCustomerFields || hasProductFields)) {
      return 'unified';
    }

    if (hasCustomerFields && !hasOrderFields) {
      return 'customers';
    }

    if (hasProductFields && !hasOrderFields) {
      return 'products';
    }

    return 'orders';
  }

  /**
   * Ingest and normalize records according to dataset type.
   * Extracts orders, customers, and products appropriately.
   */
  processUploadedDataset(parsedData, targetType = 'auto') {
    const { records, headers } = parsedData;
    const detectedType = targetType === 'auto' ? this.detectDatasetType(records, headers) : targetType;

    logger.info(`Processing uploaded dataset with ${records.length} records. Detected type: '${detectedType}'`, {
      stage: 'EXTRACT'
    });

    const headerMap = new Map();
    for (const h of headers) {
      headerMap.set(h, this.findCanonicalField(h));
    }

    // Normalized row transformer
    const normalizedRows = records.map((row, idx) => {
      const out = {};
      for (const [key, val] of Object.entries(row)) {
        const canonical = headerMap.get(key) || key;
        out[canonical] = val;
      }
      return out;
    });

    if (detectedType === 'customers') {
      const customers = normalizedRows.map((r, i) => ({
        customer_id: r.customer_id ? String(r.customer_id).trim() : `CUST-UP-${String(i + 1).padStart(4, '0')}`,
        name: r.customer_name || r.name || `Customer ${r.customer_id || i + 1}`,
        email: r.email || `customer_${i + 1}@example.com`,
        country: r.country || 'USA',
        tier: r.tier || 'Standard',
        loyalty_points: Number(r.loyalty_points) || 100,
        created_at: r.created_at || new Date().toISOString().split('T')[0]
      }));
      return { type: 'customers', customers, products: [], orders: [] };
    }

    if (detectedType === 'products') {
      const products = normalizedRows.map((r, i) => ({
        product_id: r.product_id ? String(r.product_id).trim() : `PROD-UP-${String(i + 1).padStart(4, '0')}`,
        product_name: r.product_name || r.name || `Product ${r.product_id || i + 1}`,
        category: r.category || 'General Merchandise',
        unit_price: Number(r.unit_price) || 99.99,
        stock_quantity: Number(r.stock_quantity) || 50,
        created_at: r.created_at || new Date().toISOString().split('T')[0]
      }));
      return { type: 'products', customers: [], products, orders: [] };
    }

    // Handle 'orders' and 'unified'
    const today = new Date().toISOString().split('T')[0];
    const customerMap = new Map();
    const productMap = new Map();
    const orders = [];

    normalizedRows.forEach((r, i) => {
      const orderId = r.order_id ? String(r.order_id).trim() : `ORD-UP-${String(i + 1).padStart(5, '0')}`;
      const custId = r.customer_id ? String(r.customer_id).trim() : `CUST-${(i % 10) + 1}`;
      const prodId = r.product_id ? String(r.product_id).trim() : `PROD-${(i % 8) + 101}`;

      // Date normalization
      let orderDate = r.order_date ? String(r.order_date).trim() : today;
      // Convert MM/DD/YYYY or DD-MM-YYYY to YYYY-MM-DD if needed
      if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(orderDate)) {
        const parts = orderDate.split('/');
        orderDate = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
      } else if (!/^\d{4}-\d{2}-\d{2}/.test(orderDate)) {
        const parsedTime = Date.parse(orderDate);
        orderDate = isNaN(parsedTime) ? today : new Date(parsedTime).toISOString().split('T')[0];
      }

      const qty = parseInt(r.quantity, 10);
      const quantity = isNaN(qty) || qty <= 0 ? 1 : qty;

      const price = parseFloat(r.unit_price);
      const unitPrice = isNaN(price) || price <= 0 ? 100.0 : Math.round(price * 100) / 100;

      const disc = parseFloat(r.discount);
      let discount = isNaN(disc) || disc < 0 ? 0.0 : disc;
      if (discount > 1.0 && discount <= 100.0) {
        discount = discount / 100.0; // E.g. 15% passed as 15
      }

      orders.push({
        order_id: orderId,
        customer_id: custId,
        product_id: prodId,
        order_date: orderDate,
        quantity,
        unit_price: unitPrice,
        discount,
        payment_method: r.payment_method || 'Credit Card'
      });

      // Track Customer if present
      if (!customerMap.has(custId)) {
        customerMap.set(custId, {
          customer_id: custId,
          name: r.customer_name || `Account ${custId}`,
          email: r.email || `${custId.toLowerCase().replace(/[^a-z0-9]/g, '')}@example.com`,
          country: r.country || 'USA',
          tier: r.tier || 'Standard',
          loyalty_points: Number(r.loyalty_points) || 150,
          created_at: today
        });
      }

      // Track Product if present
      if (!productMap.has(prodId)) {
        productMap.set(prodId, {
          product_id: prodId,
          product_name: r.product_name || `Item ${prodId}`,
          category: r.category || 'General',
          unit_price: unitPrice,
          stock_quantity: Number(r.stock_quantity) || 100,
          created_at: today
        });
      }
    });

    return {
      type: detectedType,
      orders,
      customers: Array.from(customerMap.values()),
      products: Array.from(productMap.values())
    };
  }

  /**
   * Generate an upload preview with metadata and sample rows
   */
  generatePreview(rawContent, filename = 'uploaded_data.csv', datasetType = 'auto') {
    const parsed = this.parseContent(rawContent);
    const detectedType = datasetType === 'auto' ? this.detectDatasetType(parsed.records, parsed.headers) : datasetType;
    const sampleRows = parsed.records.slice(0, 5);

    return {
      filename,
      format: parsed.format,
      totalRows: parsed.totalRows,
      headers: parsed.headers,
      detectedType,
      sampleRows,
      ready: parsed.totalRows > 0
    };
  }
}

module.exports = new UniversalExtractor();
