const { start, breaker } = require('./consumer');
const { startStatusServer } = require('./server');

const STATUS_PORT = parseInt(process.env.STATUS_PORT || '3001');

async function main() {
  await start();
  startStatusServer(STATUS_PORT, () => breaker.getStatus());
}

main().catch(err => {
  console.error('[PaymentsService] Fatal:', err.message);
  process.exit(1);
});
