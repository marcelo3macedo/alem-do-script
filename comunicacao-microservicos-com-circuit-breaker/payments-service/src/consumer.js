const { connect } = require('./connect');
const { CircuitBreaker } = require('./circuitBreaker');
const { processPayment } = require('./paymentGateway');
const stats = require('./stats');

const QUEUE = 'orders';
const DLX = 'orders.dlx';
const RETRY_QUEUE = 'orders.retry';
const RETRY_TTL_MS = 30000;

const breaker = new CircuitBreaker('PaymentGateway', {
  failureThreshold: 3,
  successThreshold: 2,
  timeoutMs: 15000,
  onTransition: (from, to) => stats.recordTransition(from, to),
});

async function start() {
  const connection = await connect();
  const channel = await connection.createChannel();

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
  await channel.assertQueue(QUEUE, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DLX,
      'x-dead-letter-routing-key': QUEUE,
    },
  });

  channel.prefetch(1);

  console.log(`[Consumer] Aguardando pedidos na fila "${QUEUE}"...`);

  channel.consume(QUEUE, async (msg) => {
    if (!msg) return;

    const order = JSON.parse(msg.content.toString());

    const deaths = msg.properties.headers?.['x-death'];
    const attempt = deaths ? deaths[0].count + 1 : 1;

    stats.incReceived();
    console.log(`\n[Consumer] Pedido recebido: ${order.id}  (tentativa #${attempt})`);
    console.log(`[Consumer] Circuit Breaker: ${JSON.stringify(breaker.getStatus())}`);

    try {
      const result = await breaker.execute(() => processPayment(order));
      stats.incApproved();
      console.log(`[Consumer] APROVADO — txId: ${result.transactionId}  pedido: ${order.id}`);
      channel.ack(msg);
    } catch (err) {
      stats.incFailed();
      stats.incRequeued();
      console.log(`[Consumer] FALHA — ${err.message}`);
      console.log(`[Consumer] Reenfileirando pedido ${order.id} para retry em ${RETRY_TTL_MS / 1000}s`);
      channel.nack(msg, false, false);
    }
  });
}

module.exports = { start, breaker };
