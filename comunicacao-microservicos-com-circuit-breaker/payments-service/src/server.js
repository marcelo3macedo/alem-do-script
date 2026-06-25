const http = require('http');
const stats = require('./stats');

function startStatusServer(port, getCircuitStatus) {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/status') {
      const payload = JSON.stringify({
        circuitBreaker: getCircuitStatus(),
        ...stats.snapshot(),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(payload);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  server.listen(port, () =>
    console.log(`[PaymentsService] Status endpoint: http://0.0.0.0:${port}/status`)
  );
}

module.exports = { startStatusServer };
