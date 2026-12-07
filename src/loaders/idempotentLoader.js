/**
 * Idempotent Data Warehouse Loader
 * Performs atomic transactions, upserts (ON CONFLICT DO UPDATE), and incremental loads.
 * Guarantees zero duplicate records on retries or re-runs.
 */
const warehouseManager = require('./warehouseSchema');
const Logger = require('../monitoring/logger');

const logger = new Logger('IdempotentLoader');

class IdempotentLoader {
  constructor() {
    this.warehouse = warehouseManager;
  }

  loadDimensions(transformedCustomers, transformedProducts, transformedDates) {
    const db = this.warehouse.getDb();
    logger.info(`Loading dimensions: ${transformedCustomers.length} customers, ${transformedProducts.length} products, ${transformedDates.length} dates...`, {
      stage: 'LOAD'
    });

    db.exec('BEGIN TRANSACTION;');
    try {
      // 1. Load dim_date
      const dateStmt = db.prepare(`
        INSERT OR IGNORE INTO dim_date (
          date_key, full_date, year, quarter, month, month_name, day, day_of_week, is_weekend
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);

      for (const d of transformedDates) {
        dateStmt.run(
          d.date_key,
          d.full_date,
          d.year,
          d.quarter,
          d.month,
          d.month_name,
          d.day,
          d.day_of_week,
          d.is_weekend
        );
      }

      // 2. Load dim_customers (Upsert on customer_id)
      const custStmt = db.prepare(`
        INSERT INTO dim_customers (
          customer_id, name, email, country, tier, loyalty_points, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(customer_id) DO UPDATE SET
          name = excluded.name,
          email = excluded.email,
          country = excluded.country,
          tier = excluded.tier,
          loyalty_points = excluded.loyalty_points,
          updated_at = excluded.updated_at;
      `);

      for (const c of transformedCustomers) {
        custStmt.run(
          c.customer_id,
          c.name,
          c.email,
          c.country,
          c.tier,
          c.loyalty_points,
          c.updated_at
        );
      }

      // 3. Load dim_products (Upsert on product_id)
      const prodStmt = db.prepare(`
        INSERT INTO dim_products (
          product_id, product_name, category, unit_price, price_tier, stock_quantity, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(product_id) DO UPDATE SET
          product_name = excluded.product_name,
          category = excluded.category,
          unit_price = excluded.unit_price,
          price_tier = excluded.price_tier,
          stock_quantity = excluded.stock_quantity,
          updated_at = excluded.updated_at;
      `);

      for (const p of transformedProducts) {
        prodStmt.run(
          p.product_id,
          p.product_name,
          p.category,
          p.unit_price,
          p.price_tier,
          p.stock_quantity,
          p.updated_at
        );
      }

      db.exec('COMMIT;');
      logger.success('Dimension tables successfully loaded and updated.');
    } catch (err) {
      db.exec('ROLLBACK;');
      logger.error('Failed to load dimension tables. Transaction rolled back: ' + err.message);
      throw err;
    }
  }

  loadFactOrders(factOrders, batchId) {
    const db = this.warehouse.getDb();
    logger.info(`Loading ${factOrders.length} records into fact_orders (Batch: ${batchId})...`, {
      stage: 'LOAD'
    });

    // Lookup customer_key and product_key lookup tables
    const custMap = new Map();
    const prodMap = new Map();

    const custRows = db.prepare('SELECT customer_id, customer_key FROM dim_customers;').all();
    for (const r of custRows) custMap.set(r.customer_id, r.customer_key);

    const prodRows = db.prepare('SELECT product_id, product_key FROM dim_products;').all();
    for (const r of prodRows) prodMap.set(r.product_id, r.product_key);

    db.exec('BEGIN TRANSACTION;');
    let loadedCount = 0;
    try {
      const factStmt = db.prepare(`
        INSERT INTO fact_orders (
          order_id, customer_key, product_key, date_key, quantity, unit_price,
          discount_pct, gross_amount, discount_amount, net_revenue,
          payment_method, etl_batch_id, loaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(order_id) DO UPDATE SET
          quantity = excluded.quantity,
          unit_price = excluded.unit_price,
          discount_pct = excluded.discount_pct,
          gross_amount = excluded.gross_amount,
          discount_amount = excluded.discount_amount,
          net_revenue = excluded.net_revenue,
          loaded_at = excluded.loaded_at;
      `);

      for (const order of factOrders) {
        const custKey = custMap.get(order.customer_id);
        const prodKey = prodMap.get(order.product_id);

        if (!custKey || !prodKey) {
          // If referential integrity fails in warehouse, skip or route
          continue;
        }

        factStmt.run(
          order.order_id,
          custKey,
          prodKey,
          order.date_key,
          order.quantity,
          order.unit_price,
          order.discount_pct,
          order.gross_amount,
          order.discount_amount,
          order.net_revenue,
          order.payment_method,
          batchId,
          new Date().toISOString()
        );
        loadedCount++;
      }

      db.exec('COMMIT;');
      logger.success(`Successfully loaded ${loadedCount} fact orders idempotently.`);
      
      // Refresh analytics marts
      this.refreshAnalyticsMarts();

      return loadedCount;
    } catch (err) {
      db.exec('ROLLBACK;');
      logger.error('Failed to load fact orders. Transaction rolled back: ' + err.message);
      throw err;
    }
  }

  refreshAnalyticsMarts() {
    const db = this.warehouse.getDb();
    logger.info('Refreshing downstream analytics data marts...', { stage: 'LOAD' });

    db.exec(`
      DELETE FROM mart_daily_revenue;
      INSERT INTO mart_daily_revenue (
        date_key, full_date, total_orders, total_units_sold, gross_revenue, total_discounts, net_revenue, refreshed_at
      )
      SELECT
        f.date_key,
        d.full_date,
        COUNT(f.order_id) as total_orders,
        SUM(f.quantity) as total_units_sold,
        ROUND(SUM(f.gross_amount), 2) as gross_revenue,
        ROUND(SUM(f.discount_amount), 2) as total_discounts,
        ROUND(SUM(f.net_revenue), 2) as net_revenue,
        datetime('now') as refreshed_at
      FROM fact_orders f
      JOIN dim_date d ON f.date_key = d.date_key
      GROUP BY f.date_key, d.full_date
      ORDER BY f.date_key DESC;
    `);

    logger.success('Analytics data marts successfully refreshed.');
  }

  recordPipelineRun(runId, startedAt, finishedAt, status, read, loaded, quarantined, durationMs, errorMsg = null) {
    const db = this.warehouse.getDb();
    try {
      const stmt = db.prepare(`
        INSERT INTO etl_pipeline_runs (
          run_id, started_at, finished_at, status, records_read, records_loaded,
          records_quarantined, duration_ms, error_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      stmt.run(runId, startedAt, finishedAt, status, read, loaded, quarantined, durationMs, errorMsg);
    } catch (err) {
      logger.error('Failed to record run audit in warehouse: ' + err.message);
    }
  }
}

module.exports = new IdempotentLoader();
