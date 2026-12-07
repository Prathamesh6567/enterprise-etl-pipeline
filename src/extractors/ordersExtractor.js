/**
 * Orders Extractor
 * Ingests transactional order logs and high-volume batch data (JSON and CSV formats).
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const Logger = require('../monitoring/logger');

const logger = new Logger('OrdersExtractor');

class OrdersExtractor {
  extract(filePath) {
    let targetPath = filePath;
    if (!targetPath) {
      const csvPath = path.join(config.paths.raw, 'orders.csv');
      const jsonPath = path.join(config.paths.raw, 'orders.json');
      targetPath = fs.existsSync(csvPath) ? csvPath : jsonPath;
    }

    if (!fs.existsSync(targetPath)) {
      logger.warn(`Source file not found: ${targetPath}`);
      return [];
    }

    try {
      const rawContent = fs.readFileSync(targetPath, 'utf-8');
      return this.parseContent(rawContent, targetPath);
    } catch (err) {
      logger.error(`Failed to extract orders from ${targetPath}: ${err.message}`, {
        stage: 'EXTRACT'
      });
      throw err;
    }
  }

  parseContent(content, sourceLabel = 'custom_input') {
    const trimmed = content.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const data = JSON.parse(trimmed);
      const arr = Array.isArray(data) ? data : [data];
      logger.info(`Extracted ${arr.length} transaction records from ${path.basename(sourceLabel)} [JSON format]`, {
        stage: 'EXTRACT'
      });
      return arr;
    } else {
      const data = this.parseCsv(trimmed);
      logger.info(`Extracted ${data.length} transaction records from ${path.basename(sourceLabel)} [CSV format]`, {
        stage: 'EXTRACT'
      });
      return data;
    }
  }

  parseCsv(content) {
    const lines = content.trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map(h => h.trim());
    return lines.slice(1).map(line => {
      const values = line.split(',').map(v => v.trim());
      const record = {};
      headers.forEach((h, idx) => {
        let val = values[idx] !== undefined ? values[idx] : null;
        if (val !== null && val !== '') {
          if (h === 'quantity') {
            const parsed = parseInt(val, 10);
            val = isNaN(parsed) ? val : parsed;
          } else if (h === 'unit_price' || h === 'discount') {
            const parsed = parseFloat(val);
            val = isNaN(parsed) ? val : parsed;
          }
        }
        record[h] = val;
      });
      return record;
    });
  }
}

module.exports = new OrdersExtractor();
