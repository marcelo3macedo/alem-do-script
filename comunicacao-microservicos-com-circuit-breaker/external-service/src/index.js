const express = require('express');

const app = express();
app.use(express.json());

let failureRate = parseFloat(process.env.FAILURE_RATE || '0.7');
let slowRate = parseFloat(process.env.SLOW_RATE || '0.1');
let stats = { total: 0, failures: 0, successes: 0, slow: 0 };

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/stats', (req, res) => {
  res.json({ ...stats, failureRate, slowRate });
});

app.post('/config', (req, res) => {
  const { failure_rate, slow_rate } = req.body;
  if (failure_rate !== undefined) failureRate = parseFloat(failure_rate);
  if (slow_rate !== undefined) slowRate = parseFloat(slow_rate);
  console.log(`[ExternalService] Config updated — failure: ${(failureRate * 100).toFixed(0)}%, slow: ${(slowRate * 100).toFixed(0)}%`);
  res.json({ failureRate, slowRate });
});

app.post('/process-payment', async (req, res) => {
  stats.total++;
  const roll = Math.random();

  if (roll < failureRate) {
    stats.failures++;
    console.log(`[ExternalService] FAILURE  req #${stats.total} (failures: ${stats.failures})`);
    return res.status(500).json({ error: 'Payment gateway unavailable' });
  }

  if (roll < failureRate + slowRate) {
    stats.slow++;
    console.log(`[ExternalService] SLOW     req #${stats.total} — waiting 8s...`);
    await new Promise(resolve => setTimeout(resolve, 8000));
  }

  stats.successes++;
  const txId = `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  console.log(`[ExternalService] SUCCESS  req #${stats.total}  txId: ${txId}`);
  res.json({ status: 'approved', transactionId: txId });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`[ExternalService] Running on port ${PORT}`);
  console.log(`[ExternalService] Failure rate: ${(failureRate * 100).toFixed(0)}%  Slow rate: ${(slowRate * 100).toFixed(0)}%`);
});
