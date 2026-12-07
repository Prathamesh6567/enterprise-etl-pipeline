/**
 * CRM Extractor
 * Pulls customer profile records from raw files (JSON/CSV) into the pipeline.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const Logger = require('../monitoring/logger');

const logger = new Logger('CRMExtractor');

class CRMExtractor {
  extract(filePath) {
    let targetPath = filePath;
    if (!targetPath) {
      const csvPath = path.join(config.paths.raw, 'customers.csv');
      const jsonPath = path.join(config.paths.raw, 'customers.json');
      targetPath = fs.existsSync(csvPath) ? csvPath : jsonPath;
    }

    if (!fs.existsSync(targetPath)) {
      logger.warn(`Source file not found: ${targetPath}`);
      return [];
    }

    try {
      const rawContent = fs.readFileSync(targetPath, 'utf-8');
      if (targetPath.endsWith('.json')) {
        const data = JSON.parse(rawContent);
        logger.info(`Extracted ${data.length} customer records from ${path.basename(targetPath)} [JSON format]`, {
          stage: 'EXTRACT'
        });
        return Array.isArray(data) ? data : [data];
      } else if (targetPath.endsWith('.csv')) {
        const data = this.parseCsv(rawContent);
        logger.info(`Extracted ${data.length} customer records from ${path.basename(targetPath)} [CSV format]`, {
          stage: 'EXTRACT'
        });
        return data;
      }
    } catch (err) {
      logger.error(`Failed to extract customers from ${targetPath}: ${err.message}`, {
        stage: 'EXTRACT'
      });
      throw err;
    }
    return [];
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
          if (h === 'loyalty_points') {
            const num = Number(val);
            val = isNaN(num) ? val : num;
          }
        }
        record[h] = val;
      });
      return record;
    });
  }
}

module.exports = new CRMExtractor();
