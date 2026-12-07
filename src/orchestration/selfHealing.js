/**
 * Self-Healing & Transient Fault Recovery Engine
 * Implements exponential backoff retry policies and circuit-breaker patterns.
 */
const config = require('../config');
const Logger = require('../monitoring/logger');
const alertManager = require('../monitoring/alertManager');

const logger = new Logger('SelfHealing');

class SelfHealingEngine {
  constructor() {
    this.maxRetries = config.pipeline.maxRetries || 3;
    this.baseDelay = config.pipeline.retryDelayMs || 1000;
    this.backoffFactor = config.pipeline.backoffFactor || 2;
    this.failureCount = 0;
    this.circuitOpen = false;
  }

  async executeWithRetry(operationName, taskFn) {
    if (this.circuitOpen) {
      const msg = `Circuit breaker is OPEN for '${operationName}'. Execution blocked to protect warehouse.`;
      logger.error(msg);
      throw new Error(msg);
    }

    let attempt = 0;
    while (attempt <= this.maxRetries) {
      try {
        const result = await taskFn(attempt);
        if (attempt > 0) {
          logger.success(`Self-healing succeeded for '${operationName}' after ${attempt} retries.`);
        }
        this.failureCount = 0;
        return result;
      } catch (err) {
        attempt++;
        this.failureCount++;

        if (attempt > this.maxRetries) {
          logger.error(`Exhausted all ${this.maxRetries} retries for '${operationName}'. Error: ${err.message}`);

          if (this.failureCount >= 5) {
            this.circuitOpen = true;
            alertManager.trigger(
              'CRITICAL',
              'CIRCUIT_BREAKER_TRIGGERED',
              `Circuit breaker opened due to repeated pipeline failures on '${operationName}'`,
              { failureCount: this.failureCount }
            );
          }
          throw err;
        }

        const delay = this.baseDelay * Math.pow(this.backoffFactor, attempt - 1);
        logger.warn(`Transient error in '${operationName}' (Attempt ${attempt}/${this.maxRetries}). Backing off for ${delay}ms... Details: ${err.message}`);
        await new Promise(res => setTimeout(res, delay));
      }
    }
  }

  resetCircuit() {
    this.circuitOpen = false;
    this.failureCount = 0;
    logger.info('Circuit breaker manually reset to CLOSED.');
  }
}

module.exports = new SelfHealingEngine();
