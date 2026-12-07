/**
 * Enterprise ETL & Data Warehouse Monitoring Dashboard Server
 * Serves real-time telemetry REST APIs, warehouse analytics, and interactive UI.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const pipelineRunner = require('../orchestration/pipelineRunner');
const scheduler = require('../orchestration/scheduler');
const metricsCollector = require('../monitoring/metricsCollector');
const alertManager = require('../monitoring/alertManager');
const dlq = require('../validators/deadLetterQueue');
const warehouseManager = require('../loaders/warehouseSchema');
const crmExtractor = require('../extractors/crmExtractor');
const productsExtractor = require('../extractors/productsExtractor');
const ordersExtractor = require('../extractors/ordersExtractor');
const Logger = require('../monitoring/logger');

const logger = new Logger('DashboardServer');
const PUBLIC_DIR = path.join(__dirname, 'public');

class DashboardServer {
  constructor(port = config.dashboard.port) {
    this.port = port;
    this.server = null;
  }

  start() {
    this.server = http.createServer((req, res) => {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      // Enable CORS
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }

      // ---------------------------------------------------------
      // REST API ENDPOINTS
      // ---------------------------------------------------------
      if (pathname.startsWith('/api/')) {
        return this.handleApi(req, res, pathname, url);
      }

      // ---------------------------------------------------------
      // STATIC ASSET SERVING
      // ---------------------------------------------------------
      let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
      if (!fs.existsSync(filePath)) {
        filePath = path.join(PUBLIC_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const mimeTypes = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json',
        '.png': 'image/png',
        '.svg': 'image/svg+xml'
      };

      try {
        const content = fs.readFileSync(filePath);
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
        res.end(content);
      } catch (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('File Not Found');
      }
    });

    this.server.listen(this.port, () => {
      logger.success(`🚀 Monitoring Dashboard & BI Analytics live at http://127.0.0.1:${this.port}`);
    });

    return this.server;
  }

  handleApi(req, res, pathname, url) {
    res.setHeader('Content-Type', 'application/json');

    // GET /api/status
    if (pathname === '/api/status' && req.method === 'GET') {
      const schedStatus = scheduler.getStatus();
      return res.end(JSON.stringify({
        status: 'ONLINE',
        pipelineRunning: pipelineRunner.isRunning,
        scheduler: schedStatus,
        serverTime: new Date().toISOString()
      }));
    }

    // GET /api/metrics
    if (pathname === '/api/metrics' && req.method === 'GET') {
      return res.end(JSON.stringify(metricsCollector.getSnapshot()));
    }

    // GET /api/alerts
    if (pathname === '/api/alerts' && req.method === 'GET') {
      return res.end(JSON.stringify(alertManager.getRecentAlerts(30)));
    }

    // GET /api/dlq
    if (pathname === '/api/dlq' && req.method === 'GET') {
      return res.end(JSON.stringify({
        stats: dlq.getStats(),
        records: dlq.getQuarantinedRecords(50)
      }));
    }

    // GET /api/warehouse/stats
    if (pathname === '/api/warehouse/stats' && req.method === 'GET') {
      try {
        const db = warehouseManager.getDb();
        const custCount = db.prepare('SELECT COUNT(*) as c FROM dim_customers;').get().c;
        const prodCount = db.prepare('SELECT COUNT(*) as c FROM dim_products;').get().c;
        const dateCount = db.prepare('SELECT COUNT(*) as c FROM dim_date;').get().c;
        const factCount = db.prepare('SELECT COUNT(*) as c FROM fact_orders;').get().c;
        const revSum = db.prepare('SELECT ROUND(SUM(net_revenue), 2) as rev, ROUND(SUM(gross_amount), 2) as gross, ROUND(SUM(discount_amount), 2) as disc FROM fact_orders;').get();

        return res.end(JSON.stringify({
          dimCustomers: custCount,
          dimProducts: prodCount,
          dimDate: dateCount,
          factOrders: factCount,
          netRevenue: revSum ? revSum.rev || 0 : 0,
          grossRevenue: revSum ? revSum.gross || 0 : 0,
          totalDiscount: revSum ? revSum.disc || 0 : 0
        }));
      } catch (err) {
        return res.end(JSON.stringify({ error: err.message }));
      }
    }

    // GET /api/warehouse/revenue-trend (Daily Analytics Mart)
    if (pathname === '/api/warehouse/revenue-trend' && req.method === 'GET') {
      try {
        const db = warehouseManager.getDb();
        const rows = db.prepare(`
          SELECT full_date, total_orders, total_units_sold, net_revenue
          FROM mart_daily_revenue
          ORDER BY date_key ASC
          LIMIT 30;
        `).all();
        return res.end(JSON.stringify(rows));
      } catch (err) {
        return res.end(JSON.stringify([]));
      }
    }

    // GET /api/warehouse/category-performance
    if (pathname === '/api/warehouse/category-performance' && req.method === 'GET') {
      try {
        const db = warehouseManager.getDb();
        const rows = db.prepare(`
          SELECT p.category, COUNT(f.order_id) as order_count, SUM(f.quantity) as units_sold, ROUND(SUM(f.net_revenue), 2) as total_revenue
          FROM fact_orders f
          JOIN dim_products p ON f.product_key = p.product_key
          GROUP BY p.category
          ORDER BY total_revenue DESC;
        `).all();
        return res.end(JSON.stringify(rows));
      } catch (err) {
        return res.end(JSON.stringify([]));
      }
    }

    // GET /api/warehouse/top-customers
    if (pathname === '/api/warehouse/top-customers' && req.method === 'GET') {
      try {
        const db = warehouseManager.getDb();
        const rows = db.prepare(`
          SELECT c.customer_id, c.name, c.tier, c.country, COUNT(f.order_id) as total_orders, ROUND(SUM(f.net_revenue), 2) as lifetime_value
          FROM fact_orders f
          JOIN dim_customers c ON f.customer_key = c.customer_key
          GROUP BY c.customer_id, c.name, c.tier, c.country
          ORDER BY lifetime_value DESC
          LIMIT 8;
        `).all();
        return res.end(JSON.stringify(rows));
      } catch (err) {
        return res.end(JSON.stringify([]));
      }
    }

    // POST /api/pipeline/run (Trigger Manual Run)
    if (pathname === '/api/pipeline/run' && req.method === 'POST') {
      pipelineRunner.run()
        .then(summary => res.end(JSON.stringify({ success: true, summary })))
        .catch(err => {
          res.writeHead(500);
          res.end(JSON.stringify({ success: false, error: err.message }));
        });
      return;
    }

    // POST /api/pipeline/run-drift (Simulate Schema Drift Ingestion)
    if (pathname === '/api/pipeline/run-drift' && req.method === 'POST') {
      pipelineRunner.run({ ordersPath: path.join(config.paths.sampleDrift, 'orders_drift_batch.json') })
        .then(summary => res.end(JSON.stringify({ success: true, summary })))
        .catch(err => {
          res.writeHead(500);
          res.end(JSON.stringify({ success: false, error: err.message }));
        });
      return;
    }

    // POST /api/pipeline/ingest (Extract & Ingest Custom Provided Data)
    if (pathname === '/api/pipeline/ingest' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', async () => {
        try {
          const payload = JSON.parse(body || '{}');
          const sourceType = payload.sourceType || 'auto';
          const content = payload.content || '';
          let parsedRecords = payload.records || null;

          if (!parsedRecords && typeof content === 'string') {
            const trimmed = content.trim();
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
              const j = JSON.parse(trimmed);
              parsedRecords = Array.isArray(j) ? j : [j];
            } else {
              // Parse CSV
              if (sourceType === 'customers') {
                parsedRecords = crmExtractor.parseCsv(trimmed);
              } else if (sourceType === 'products') {
                parsedRecords = productsExtractor.parseCsv(trimmed);
              } else {
                parsedRecords = ordersExtractor.parseCsv(trimmed);
              }
            }
          }

          if (!Array.isArray(parsedRecords) || parsedRecords.length === 0) {
            res.writeHead(400);
            return res.end(JSON.stringify({ success: false, error: 'No valid records found in submitted data.' }));
          }

          // Stage to data/raw/custom_ingest_<timestamp>.json for audit trail
          const rawStagePath = path.join(config.paths.raw, `custom_ingest_${Date.now()}.json`);
          fs.writeFileSync(rawStagePath, JSON.stringify(parsedRecords, null, 2), 'utf-8');

          const summary = await pipelineRunner.run({
            customData: {
              sourceType,
              records: parsedRecords
            }
          });

          res.end(JSON.stringify({
            success: true,
            recordsExtracted: parsedRecords.length,
            summary
          }));
        } catch (err) {
          logger.error('Failed to ingest custom data: ' + err.message);
          res.writeHead(500);
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    // POST /api/scheduler/toggle
    if (pathname === '/api/scheduler/toggle' && req.method === 'POST') {
      if (scheduler.isActive) {
        scheduler.stop();
      } else {
        scheduler.start(30);
      }
      return res.end(JSON.stringify({ scheduler: scheduler.getStatus() }));
    }

    // POST /api/dlq/clear
    if (pathname === '/api/dlq/clear' && req.method === 'POST') {
      const ok = dlq.clear();
      return res.end(JSON.stringify({ success: ok }));
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Endpoint not found' }));
  }
}

module.exports = DashboardServer;

if (require.main === module) {
  const server = new DashboardServer();
  server.start();
}
