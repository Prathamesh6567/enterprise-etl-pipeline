/**
 * Automated Pipeline Scheduler
 * Executes jobs on a configurable recurring cron/interval schedule.
 * Automatically recovers from transient interruptions.
 */
const pipelineRunner = require('./pipelineRunner');
const config = require('../config');
const Logger = require('../monitoring/logger');

const logger = new Logger('Scheduler');

class PipelineScheduler {
  constructor() {
    this.timer = null;
    this.intervalSeconds = config.scheduler.defaultIntervalSeconds || 60;
    this.isActive = false;
    this.lastRun = null;
    this.nextRun = null;
  }

  start(intervalSeconds) {
    if (this.isActive) {
      logger.warn('Scheduler is already active.');
      return;
    }

    if (intervalSeconds) {
      this.intervalSeconds = intervalSeconds;
    }

    this.isActive = true;
    logger.info(`Starting automated pipeline scheduler (Interval: ${this.intervalSeconds}s)...`);
    this.scheduleNextRun();
  }

  scheduleNextRun() {
    if (!this.isActive) return;

    this.nextRun = new Date(Date.now() + this.intervalSeconds * 1000).toISOString();

    this.timer = setTimeout(async () => {
      try {
        logger.info('Scheduled pipeline execution starting...');
        this.lastRun = new Date().toISOString();
        await pipelineRunner.run();
      } catch (err) {
        logger.error(`Scheduled run encountered error: ${err.message}. Scheduler continuing next cycle.`);
      } finally {
        if (this.isActive) {
          this.scheduleNextRun();
        }
      }
    }, this.intervalSeconds * 1000);
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.isActive = false;
    this.nextRun = null;
    logger.info('Automated pipeline scheduler stopped.');
  }

  getStatus() {
    return {
      isActive: this.isActive,
      intervalSeconds: this.intervalSeconds,
      lastRun: this.lastRun,
      nextRun: this.nextRun,
      isPipelineRunning: pipelineRunner.isRunning
    };
  }
}

module.exports = new PipelineScheduler();
