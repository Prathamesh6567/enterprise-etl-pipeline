/**
 * Enterprise Schema Validator & Schema Drift Engine
 * Validates dataset structures, catches contract violations, and evolves schemas safely.
 */
const Logger = require('../monitoring/logger');
const alertManager = require('../monitoring/alertManager');

const logger = new Logger('SchemaValidator');

// Canonical Schema Contracts
const CONTRACTS = {
  customers: {
    version: '1.0',
    requiredFields: ['customer_id', 'name', 'email', 'country', 'created_at'],
    fieldTypes: {
      customer_id: 'string',
      name: 'string',
      email: 'string',
      country: 'string',
      tier: 'string',
      loyalty_points: 'number',
      created_at: 'string'
    },
    allowedOptionalFields: ['tier', 'loyalty_points', 'phone', 'metadata']
  },
  products: {
    version: '1.0',
    requiredFields: ['product_id', 'product_name', 'category', 'unit_price'],
    fieldTypes: {
      product_id: 'string',
      product_name: 'string',
      category: 'string',
      unit_price: 'number',
      stock_quantity: 'number',
      created_at: 'string'
    },
    allowedOptionalFields: ['stock_quantity', 'supplier_id', 'sku', 'tags']
  },
  orders: {
    version: '1.0',
    requiredFields: ['order_id', 'customer_id', 'product_id', 'order_date', 'quantity', 'unit_price'],
    fieldTypes: {
      order_id: 'string',
      customer_id: 'string',
      product_id: 'string',
      order_date: 'string',
      quantity: 'number',
      unit_price: 'number',
      discount: 'number',
      payment_method: 'string'
    },
    allowedOptionalFields: ['discount', 'payment_method', 'shipping_address', 'promo_code']
  }
};

class SchemaValidator {
  constructor() {
    this.contracts = CONTRACTS;
    this.evolvedFields = {
      customers: new Set(),
      products: new Set(),
      orders: new Set()
    };
  }

  getContract(source) {
    return this.contracts[source] || null;
  }

  /**
   * Inspect a batch of records for schema drift
   */
  inspectSchemaDrift(source, sampleRecord) {
    const contract = this.getContract(source);
    if (!contract || !sampleRecord) return { hasDrift: false };

    const expectedKeys = new Set([
      ...contract.requiredFields,
      ...Object.keys(contract.fieldTypes),
      ...contract.allowedOptionalFields,
      ...this.evolvedFields[source]
    ]);

    const actualKeys = Object.keys(sampleRecord);
    const newUnknownFields = actualKeys.filter(k => !expectedKeys.has(k));
    const missingRequired = contract.requiredFields.filter(k => !(k in sampleRecord));

    if (newUnknownFields.length > 0 || missingRequired.length > 0) {
      const driftInfo = {
        hasDrift: true,
        source,
        version: contract.version,
        newUnknownFields,
        missingRequired,
        recommendation: newUnknownFields.length > 0
          ? 'Safe nullable evolution or field quarantine'
          : 'FATAL: Required source contract broken'
      };

      // Register safely evolved fields
      newUnknownFields.forEach(f => this.evolvedFields[source].add(f));

      logger.warn(`Schema drift detected in source '${source}':`, {
        stage: 'SCHEMA_CHECK',
        ...driftInfo
      });

      alertManager.trigger(
        'WARNING',
        'SCHEMA_DRIFT',
        `Upstream schema drift in '${source}': new fields [${newUnknownFields.join(', ')}]`,
        driftInfo
      );

      return driftInfo;
    }

    return { hasDrift: false };
  }

  /**
   * Validate a single record against schema contract
   */
  validateRecordSchema(source, record) {
    const contract = this.getContract(source);
    if (!contract) return { valid: true };

    // 1. Missing required fields check
    for (const reqField of contract.requiredFields) {
      if (record[reqField] === undefined || record[reqField] === null || record[reqField] === '') {
        return {
          valid: false,
          rule: 'SCHEMA_MISSING_REQUIRED',
          error: `Missing required field: '${reqField}'`
        };
      }
    }

    // 2. Data type mismatch check
    for (const [field, expectedType] of Object.entries(contract.fieldTypes)) {
      if (record[field] !== undefined && record[field] !== null) {
        const actualType = typeof record[field];
        if (expectedType === 'number') {
          const num = Number(record[field]);
          if (isNaN(num)) {
            return {
              valid: false,
              rule: 'SCHEMA_TYPE_MISMATCH',
              error: `Field '${field}' expected type '${expectedType}', got value '${record[field]}'`
            };
          }
        } else if (actualType !== expectedType) {
          return {
            valid: false,
            rule: 'SCHEMA_TYPE_MISMATCH',
            error: `Field '${field}' expected type '${expectedType}', got '${actualType}'`
          };
        }
      }
    }

    return { valid: true };
  }
}

module.exports = new SchemaValidator();
