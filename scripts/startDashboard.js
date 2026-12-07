/**
 * CLI Starter for Enterprise Monitoring Dashboard
 */
const DashboardServer = require('../src/dashboard/server');

const server = new DashboardServer(3000);
server.start();

console.log('\n======================================================');
console.log('       ENTERPRISE ETL OBSERVABILITY DASHBOARD         ');
console.log('======================================================');
console.log(' Web Dashboard:   http://127.0.0.1:3000');
console.log(' REST APIs:       http://127.0.0.1:3000/api/status');
console.log('                  http://127.0.0.1:3000/api/metrics');
console.log('                  http://127.0.0.1:3000/api/warehouse/stats');
console.log(' Press Ctrl+C to terminate server.');
console.log('======================================================\n');
