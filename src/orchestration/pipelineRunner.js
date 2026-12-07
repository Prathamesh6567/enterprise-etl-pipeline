/**
 * End-to-End Enterprise ETL Pipeline Runner
 * Orchestrates: Extract -> Schema Validation -> Quality Rules -> DLQ -> Transform -> Load -> Marts -> Telemetry
 */
const { randomUUID } = require('node:crypto');
const crmExtractor = require('../extractors/crmExtractor');
const productsExtractor = require('../extractors/productsExtractor');
const ordersExtractor = require('../extractors/ordersExtractor');
const schemaValidator = require('../validators/schemaValidator');
const dataQualityRules = require('../validators/dataQualityRules');
const dlq = require('../validators/deadLetterQueue');
const dimensionBuilder = require('../transformers/dimensionBuilder');
const parallelEngine = require('../transformers/parallelEngine');
const factBuilder = require('../transformers/factBuilder');
const idempotentLoader = require('../loaders/idempotentLoader');
const selfHealing = require('./selfHealing');
const loggerMod = require('../monitoring/logger');
const alertManager = require('../monitoring/alertManager');
const metricsCollector = require('../monitoring/metricsCollector');

const logger = new loggerMod('PipelineRunner');

class PipelineRunner {
  constructor() {
    this.isRunning = false;
  }

  async run(options = {}) {
    if (this.isRunning) {
      logger.warn('Pipeline run already in progress. Skipping trigger.');
      return { status: 'SKIPPED_ALREADY_RUNNING' };
    }

    this.isRunning = true;
    const runId = options.runId || randomUUID();
    const startedAt = new Date().toISOString();
    const startTime = Date.now();

    logger.info(`================================================================`);
    logger.info(`Starting Enterprise ETL Pipeline Run [${runId}]`, { runId, stage: 'START' });
    logger.info(`================================================================`);

    let totalRead = 0;
    let totalLoaded = 0;
    let totalQuarantined = 0;
    let schemaDriftEvent = null;

    try {
      // -------------------------------------------------------------
      // STAGE 1: EXTRACT
      // -------------------------------------------------------------
      logger.info('>>> Stage 1: Extracting raw data from multiple sources...', { runId, stage: 'EXTRACT' });
      
      let rawCustomers = [];
      let rawProducts = [];
      let rawOrders = [];

      if (options.customData && Array.isArray(options.customData.records)) {
        const cType = options.customData.sourceType || 'auto';
        const recs = options.customData.records;
        logger.info(`Custom batch provided from dashboard (${recs.length} records, type: ${cType})`, {
          runId,
          stage: 'EXTRACT'
        });

        if (cType === 'orders' || (cType === 'auto' && recs[0] && recs[0].order_id)) {
          rawOrders = recs;
          rawCustomers = crmExtractor.extract(options.customerPath);
          rawProducts = productsExtractor.extract(options.productPath);
          totalRead = recs.length;
        } else if (cType === 'customers' || (cType === 'auto' && recs[0] && recs[0].customer_id && !recs[0].order_id)) {
          rawCustomers = recs;
          totalRead = recs.length;
        } else if (cType === 'products' || (cType === 'auto' && recs[0] && recs[0].product_id && !recs[0].order_id)) {
          rawProducts = recs;
          totalRead = recs.length;
        } else {
          rawOrders = recs;
          rawCustomers = crmExtractor.extract(options.customerPath);
          rawProducts = productsExtractor.extract(options.productPath);
          totalRead = recs.length;
        }
      } else {
        rawCustomers = crmExtractor.extract(options.customerPath);
        rawProducts = productsExtractor.extract(options.productPath);
        rawOrders = ordersExtractor.extract(options.ordersPath);
        totalRead = rawCustomers.length + rawProducts.length + rawOrders.length;
      }

      logger.info(`Extracted ${totalRead} records for processing.`, {
        runId,
        stage: 'EXTRACT'
      });

      // -------------------------------------------------------------
      // STAGE 2 & 3: SCHEMA INSPECTION & DATA QUALITY VALIDATION
      // -------------------------------------------------------------
      logger.info('>>> Stage 2 & 3: Validating source contracts & business rules...', { runId, stage: 'VALIDATE' });

      // Check schema drift on sample orders
      if (rawOrders.length > 0) {
        const driftCheck = schemaValidator.inspectSchemaDrift('orders', rawOrders[0]);
        if (driftCheck.hasDrift) {
          schemaDriftEvent = driftCheck;
        }
      }

      // Validate Customers
      const validCustomers = [];
      for (const c of rawCustomers) {
        const schemaRes = schemaValidator.validateRecordSchema('customers', c);
        if (!schemaRes.valid) {
          dlq.quarantineRecord('customers', c, schemaRes.error, schemaRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        const ruleRes = dataQualityRules.validateCustomer(c);
        if (!ruleRes.valid) {
          dlq.quarantineRecord('customers', c, ruleRes.error, ruleRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        validCustomers.push(c);
      }

      // Validate Products
      const validProducts = [];
      for (const p of rawProducts) {
        const schemaRes = schemaValidator.validateRecordSchema('products', p);
        if (!schemaRes.valid) {
          dlq.quarantineRecord('products', p, schemaRes.error, schemaRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        const ruleRes = dataQualityRules.validateProduct(p);
        if (!ruleRes.valid) {
          dlq.quarantineRecord('products', p, ruleRes.error, ruleRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        validProducts.push(p);
      }

      // Validate Orders
      const validOrders = [];
      const orderDates = [];
      for (const o of rawOrders) {
        const schemaRes = schemaValidator.validateRecordSchema('orders', o);
        if (!schemaRes.valid) {
          dlq.quarantineRecord('orders', o, schemaRes.error, schemaRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        const ruleRes = dataQualityRules.validateOrder(o);
        if (!ruleRes.valid) {
          dlq.quarantineRecord('orders', o, ruleRes.error, ruleRes.rule, runId);
          totalQuarantined++;
          continue;
        }
        validOrders.push(o);
        orderDates.push(o.order_date);
      }

      logger.info(`Validation Summary: ${validOrders.length} valid orders, ${validCustomers.length} valid customers, ${validProducts.length} valid products. Quarantined: ${totalQuarantined}`, {
        runId,
        stage: 'VALIDATE'
      });

      // -------------------------------------------------------------
      // STAGE 4: TRANSFORM (DIMENSIONS & PARALLEL FACT PROCESSING)
      // -------------------------------------------------------------
      logger.info('>>> Stage 4: Transforming & enriching dimensions and fact records...', { runId, stage: 'TRANSFORM' });

      // Transform Dimensions
      const dimCustomers = dimensionBuilder.buildCustomers(validCustomers);
      const dimProducts = dimensionBuilder.buildProducts(validProducts);
      const dimDates = dimensionBuilder.buildDates(orderDates);

      // Transform Facts via Parallel Engine
      const transformedOrders = await parallelEngine.transformInParallel(validOrders);

      // -------------------------------------------------------------
      // STAGE 5: IDEMPOTENT LOAD INTO DATA WAREHOUSE
      // -------------------------------------------------------------
      logger.info('>>> Stage 5: Loading into Data Warehouse with self-healing transaction...', { runId, stage: 'LOAD' });

      await selfHealing.executeWithRetry('LoadDimensions', async () => {
        idempotentLoader.loadDimensions(dimCustomers, dimProducts, dimDates);
      });

      const loadedFacts = await selfHealing.executeWithRetry('LoadFactOrders', async () => {
        return idempotentLoader.loadFactOrders(transformedOrders, runId);
      });

      totalLoaded = dimCustomers.length + dimProducts.length + loadedFacts;

      // -------------------------------------------------------------
      // STAGE 6: TELEMETRY & OBSERVABILITY
      // -------------------------------------------------------------
      const durationMs = Date.now() - startTime;
      const finishedAt = new Date().toISOString();

      idempotentLoader.recordPipelineRun(
        runId,
        startedAt,
        finishedAt,
        'SUCCESS',
        totalRead,
        totalLoaded,
        totalQuarantined,
        durationMs
      );

      const runSummary = {
        runId,
        timestamp: finishedAt,
        status: 'SUCCESS',
        durationMs,
        recordsProcessed: totalRead,
        recordsLoaded: totalLoaded,
        recordsQuarantined: totalQuarantined,
        schemaDriftDetected: !!schemaDriftEvent,
        driftSource: schemaDriftEvent ? schemaDriftEvent.source : null,
        driftVersion: schemaDriftEvent ? schemaDriftEvent.version : null,
        driftDetails: schemaDriftEvent
      };

      // Check SLA and error alerts
      alertManager.checkBatchMetrics(runSummary);

      // Record in metrics store
      metricsCollector.recordRun(runSummary);

      logger.success(`================================================================`);
      logger.success(`ETL Pipeline Run [${runId}] COMPLETED in ${durationMs}ms`);
      logger.success(`Loaded: ${totalLoaded} records | Quarantined: ${totalQuarantined} records`);
      logger.success(`================================================================`);

      this.isRunning = false;
      return runSummary;
    } catch (err) {
      const durationMs = Date.now() - startTime;
      const finishedAt = new Date().toISOString();

      logger.error(`ETL Pipeline Run [${runId}] FAILED: ${err.message}`, {
        runId,
        stage: 'ERROR',
        stack: err.stack
      });

      idempotentLoader.recordPipelineRun(
        runId,
        startedAt,
        finishedAt,
        'FAILED',
        totalRead,
        totalLoaded,
        totalQuarantined,
        durationMs,
        err.message
      );

      const runSummary = {
        runId,
        timestamp: finishedAt,
        status: 'FAILED',
        durationMs,
        recordsProcessed: totalRead,
        recordsLoaded: totalLoaded,
        recordsQuarantined: totalQuarantined,
        error: err.message
      };

      alertManager.trigger('CRITICAL', 'PIPELINE_RUN_FAILURE', `ETL Pipeline execution failed: ${err.message}`, {
        runId,
        durationMs
      });

      metricsCollector.recordRun(runSummary);

      this.isRunning = false;
      throw err;
    }
  }
}

module.exports = new PipelineRunner();
