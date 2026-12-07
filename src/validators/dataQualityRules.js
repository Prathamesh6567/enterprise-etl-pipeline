/**
 * Business & Data Quality Validation Rules
 * Source-level assertions to catch bad, incomplete, or corrupted records.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}/;

const ALLOWED_CATEGORIES = new Set([
  'Electronics',
  'Software',
  'Cloud Services',
  'Accessories',
  'Networking',
  'Storage'
]);

const ALLOWED_PAYMENT_METHODS = new Set([
  'Credit Card',
  'Bank Transfer',
  'PayPal',
  'Invoice',
  'Crypto'
]);

class DataQualityRules {
  /**
   * Validate Customer Record
   */
  validateCustomer(record) {
    if (!record.customer_id || typeof record.customer_id !== 'string') {
      return { valid: false, rule: 'CUSTOMER_ID_INVALID', error: 'Invalid or missing customer_id' };
    }

    if (!record.name || record.name.trim().length < 2) {
      return { valid: false, rule: 'CUSTOMER_NAME_EMPTY', error: 'Customer name is too short or empty' };
    }

    if (!record.email || !EMAIL_REGEX.test(record.email)) {
      return { valid: false, rule: 'EMAIL_FORMAT_INVALID', error: `Malformed email address: '${record.email}'` };
    }

    if (record.loyalty_points !== undefined && record.loyalty_points !== null) {
      const pts = Number(record.loyalty_points);
      if (isNaN(pts) || pts < 0) {
        return { valid: false, rule: 'LOYALTY_POINTS_NEGATIVE', error: 'Loyalty points cannot be negative' };
      }
    }

    return { valid: true };
  }

  /**
   * Validate Product Record
   */
  validateProduct(record) {
    if (!record.product_id) {
      return { valid: false, rule: 'PRODUCT_ID_MISSING', error: 'Missing product_id' };
    }

    if (!record.product_name || record.product_name.trim().length === 0) {
      return { valid: false, rule: 'PRODUCT_NAME_EMPTY', error: 'Product name cannot be empty' };
    }

    const price = Number(record.unit_price);
    if (isNaN(price) || price <= 0) {
      return { valid: false, rule: 'PRICE_NON_POSITIVE', error: `Unit price must be > 0, got ${record.unit_price}` };
    }

    if (record.stock_quantity !== undefined && record.stock_quantity !== null) {
      const stock = Number(record.stock_quantity);
      if (isNaN(stock) || stock < 0) {
        return { valid: false, rule: 'STOCK_NEGATIVE', error: 'Stock quantity cannot be negative' };
      }
    }

    return { valid: true };
  }

  /**
   * Validate Order / Transaction Record
   */
  validateOrder(record) {
    if (!record.order_id) {
      return { valid: false, rule: 'ORDER_ID_MISSING', error: 'Missing order_id' };
    }

    if (!record.customer_id) {
      return { valid: false, rule: 'CUSTOMER_ID_MISSING', error: 'Order missing customer_id reference' };
    }

    if (!record.product_id) {
      return { valid: false, rule: 'PRODUCT_ID_MISSING', error: 'Order missing product_id reference' };
    }

    if (!record.order_date || !DATE_REGEX.test(record.order_date)) {
      return { valid: false, rule: 'DATE_FORMAT_INVALID', error: `Invalid date format '${record.order_date}', expected YYYY-MM-DD` };
    }

    const qty = Number(record.quantity);
    if (isNaN(qty) || qty <= 0 || !Number.isInteger(qty)) {
      return { valid: false, rule: 'QUANTITY_INVALID', error: `Quantity must be a positive integer, got ${record.quantity}` };
    }

    const price = Number(record.unit_price);
    if (isNaN(price) || price <= 0) {
      return { valid: false, rule: 'PRICE_INVALID', error: `Unit price must be > 0, got ${record.unit_price}` };
    }

    if (record.discount !== undefined && record.discount !== null) {
      const discount = Number(record.discount);
      if (isNaN(discount) || discount < 0 || discount > 1.0) {
        return { valid: false, rule: 'DISCOUNT_RANGE_INVALID', error: `Discount must be between 0.0 and 1.0, got ${record.discount}` };
      }
    }

    return { valid: true };
  }
}

module.exports = new DataQualityRules();
