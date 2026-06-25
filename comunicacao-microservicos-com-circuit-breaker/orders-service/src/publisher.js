const { connect } = require('./connect');

const QUEUE = 'orders';
const DLX = 'orders.dlx';
const RETRY_QUEUE = 'orders.retry';
const RETRY_TTL_MS = 30000;

let channel = null;

async function setup() {
  const connection = await connect();
  channel = await connection.createChannel();

  await channel.assertExchange(DLX, 'direct', { durable: true });

  await channel.assertQueue(RETRY_QUEUE, {
    durable: true,
    arguments: {
      'x-message-ttl': RETRY_TTL_MS,
      'x-dead-letter-exchange': '',
      'x-dead-letter-routing-key': QUEUE,
    },
  });
  await channel.bindQueue(RETRY_QUEUE, DLX, QUEUE);

  // Fila principal: mensagens rejeitadas vão para o DLX
  await channel.assertQueue(QUEUE, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DLX,
      'x-dead-letter-routing-key': QUEUE,
    },
  });

  console.log('[Publisher] Queues ready');
}

function publish(order) {
  if (!channel) throw new Error('Publisher not initialized — call setup() first');
  channel.sendToQueue(QUEUE, Buffer.from(JSON.stringify(order)), { persistent: true });
  console.log(`[Publisher] Queued order ${order.id}`);
}

module.exports = { setup, publish };
