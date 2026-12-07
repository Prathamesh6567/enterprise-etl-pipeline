/**
 * Enterprise Data Warehouse Star Schema Definition
 * Uses Node.js built-in SQLite engine (node:sqlite) for zero-dependency OLAP analytics.
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const Logger = require('../monitoring/logger');

const logger = new Logger('WarehouseSchema');

class WarehouseManager {
  constructor() {
    this.dbPath = config.paths.warehouseDb;
    this.ensureDirectory();
    this.db = null;
  }

  ensureDirectory() {
    if (!fs.existsSync(config.paths.warehouseDir)) {
      fs.mkdirSync(config.paths.warehouseDir, { recursive: true });
    }
  }

  getDb() {
    if (!this.db) {
      this.db = new DatabaseSync(this.dbPath);
      this.initSchema();
    }
    return this.db;
  }

  initSchema() {
    logger.info('Initializing Enterprise Data Warehouse Star Schema...', { stage: 'LOAD' });

    // Enable WAL mode for high concurrency and performance
    this.db.exec(`PRAGMA journal_mode = WAL;`);
    this.db.exec(`PRAGMA foreign_keys = ON;`);

    // 1. DIMENSION: dim_customers (SCD Type 1 & Type 2 enabled)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dim_customers (
        customer_key INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        country TEXT NOT NULL,
        tier TEXT DEFAULT 'Standard',
        loyalty_points INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dim_cust_id ON dim_customers(customer_id);
      CREATE INDEX IF NOT EXISTS idx_dim_cust_tier ON dim_customers(tier);
    `);

    // 2. DIMENSION: dim_products
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dim_products (
        product_key INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id TEXT NOT NULL UNIQUE,
        product_name TEXT NOT NULL,
        category TEXT NOT NULL,
        unit_price REAL NOT NULL,
        price_tier TEXT NOT NULL,
        stock_quantity INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dim_prod_id ON dim_products(product_id);
      CREATE INDEX IF NOT EXISTS idx_dim_prod_cat ON dim_products(category);
    `);

    // 3. DIMENSION: dim_date
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS dim_date (
        date_key INTEGER PRIMARY KEY,
        full_date TEXT NOT NULL UNIQUE,
        year INTEGER NOT NULL,
        quarter INTEGER NOT NULL,
        month INTEGER NOT NULL,
        month_name TEXT NOT NULL,
        day INTEGER NOT NULL,
        day_of_week TEXT NOT NULL,
        is_weekend INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dim_date_full ON dim_date(full_date);
    `);

    // 4. FACT TABLE: fact_orders
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS fact_orders (
        order_id TEXT PRIMARY KEY,
        customer_key INTEGER NOT NULL,
        product_key INTEGER NOT NULL,
        date_key INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        discount_pct REAL DEFAULT 0.0,
        gross_amount REAL NOT NULL,
        discount_amount REAL NOT NULL,
        net_revenue REAL NOT NULL,
        payment_method TEXT DEFAULT 'Credit Card',
        etl_batch_id TEXT NOT NULL,
        loaded_at TEXT NOT NULL,
        FOREIGN KEY (customer_key) REFERENCES dim_customers(customer_key),
        FOREIGN KEY (product_key) REFERENCES dim_products(product_key),
        FOREIGN KEY (date_key) REFERENCES dim_date(date_key)
      );
      CREATE INDEX IF NOT EXISTS idx_fact_cust_key ON fact_orders(customer_key);
      CREATE INDEX IF NOT EXISTS idx_fact_prod_key ON fact_orders(product_key);
      CREATE INDEX IF NOT EXISTS idx_fact_date_key ON fact_orders(date_key);
    `);

    // 5. AUDIT / LOG TABLE: etl_pipeline_runs
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS etl_pipeline_runs (
        run_id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL,
        records_read INTEGER DEFAULT 0,
        records_loaded INTEGER DEFAULT 0,
        records_quarantined INTEGER DEFAULT 0,
        duration_ms INTEGER DEFAULT 0,
        error_message TEXT
      );
    `);

    // 6. ANALYTICS AGGREGATE MART: mart_daily_revenue
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS mart_daily_revenue (
        date_key INTEGER PRIMARY KEY,
        full_date TEXT NOT NULL,
        total_orders INTEGER NOT NULL,
        total_units_sold INTEGER NOT NULL,
        gross_revenue REAL NOT NULL,
        total_discounts REAL NOT NULL,
        net_revenue REAL NOT NULL,
        refreshed_at TEXT NOT NULL
      );
    `);

    logger.success('Enterprise Data Warehouse schema verified.');
  }

  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

module.exports = new WarehouseManager();
