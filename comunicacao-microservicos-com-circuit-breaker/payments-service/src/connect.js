const amqp = require('amqplib');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

async function connect(retries = 15, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const connection = await amqp.connect(RABBITMQ_URL);
      console.log('[RabbitMQ] Connected');
      connection.on('error', err => console.error('[RabbitMQ] Connection error:', err.message));
      return connection;
    } catch (err) {
      console.log(`[RabbitMQ] Attempt ${attempt}/${retries} failed: ${err.message}`);
      if (attempt < retries) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw new Error('[RabbitMQ] Could not connect after all retries');
}

module.exports = { connect };
