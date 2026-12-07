/**
 * Parallel Batch Transformation Engine
 * Distributes large transactional records across multiple Worker Threads.
 */
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const config = require('../config');
const factBuilder = require('./factBuilder');
const Logger = require('../monitoring/logger');

const logger = new Logger('ParallelEngine');

class ParallelEngine {
  constructor() {
    this.workerScript = path.join(__dirname, 'workerTransform.js');
    this.numWorkers = config.pipeline.parallelWorkers || 4;
  }

  /**
   * Transforms orders using parallel worker threads
   */
  async transformInParallel(validOrders) {
    if (!validOrders || validOrders.length === 0) return [];

    // For very small batches, overhead of worker spawn isn't worth it
    if (validOrders.length < 100) {
      return factBuilder.transformBatch(validOrders);
    }

    const startTime = Date.now();
    const workerCount = Math.min(this.numWorkers, Math.ceil(validOrders.length / 100));
    const chunkSize = Math.ceil(validOrders.length / workerCount);

    logger.info(`Distributing ${validOrders.length} records across ${workerCount} worker threads (Chunk size: ~${chunkSize})...`, {
      stage: 'TRANSFORM'
    });

    const promises = [];
    for (let i = 0; i < workerCount; i++) {
      const chunk = validOrders.slice(i * chunkSize, (i + 1) * chunkSize);
      if (chunk.length === 0) continue;

      promises.push(this.runWorker(chunk, i + 1));
    }

    const results = await Promise.all(promises);
    const flattened = results.flatMap(r => r.transformed);
    const totalDuration = Date.now() - startTime;

    logger.success(`Parallel transform completed in ${totalDuration}ms for ${flattened.length} records (~${Math.round(flattened.length / (totalDuration / 1000))} rec/sec).`);

    return flattened;
  }

  runWorker(chunk, workerId) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(this.workerScript);

      worker.on('message', data => {
        worker.terminate();
        resolve(data);
      });

      worker.on('error', err => {
        worker.terminate();
        logger.error(`Worker #${workerId} failed: ${err.message}`);
        reject(err);
      });

      worker.on('exit', code => {
        if (code !== 0) {
          reject(new Error(`Worker #${workerId} exited with code ${code}`));
        }
      });

      worker.postMessage({ chunk, workerId });
    });
  }
}

module.exports = new ParallelEngine();
