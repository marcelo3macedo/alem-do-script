const axios = require('axios');

const EXTERNAL_URL = process.env.EXTERNAL_SERVICE_URL || 'http://localhost:3002';
const CALL_TIMEOUT_MS = 5000;

async function processPayment(order) {
  const response = await axios.post(
    `${EXTERNAL_URL}/process-payment`,
    { orderId: order.id, amount: order.amount },
    { timeout: CALL_TIMEOUT_MS }
  );
  return response.data;
}

module.exports = { processPayment };
