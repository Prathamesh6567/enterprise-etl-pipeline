/**
 * Worker Thread for Parallel Batch Transformation
 */
const { parentPort } = require('node:worker_threads');
const factBuilder = require('./factBuilder');

if (parentPort) {
  parentPort.on('message', ({ chunk, workerId }) => {
    const startTime = Date.now();
    const transformed = factBuilder.transformBatch(chunk);
    const duration = Date.now() - startTime;

    parentPort.postMessage({
      workerId,
      transformed,
      count: transformed.length,
      durationMs: duration
    });
  });
}
