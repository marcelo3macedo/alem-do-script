const express = require('express');
const { setup, publish } = require('./publisher');

const app = express();
app.use(express.json());

let orderCounter = 0;

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.post('/orders', async (req, res) => {
  try {
    const order = {
      id: `ORDER-${String(++orderCounter).padStart(4, '0')}-${Date.now()}`,
      product: req.body.product || 'Unknown',
      amount: req.body.amount || 0,
      createdAt: new Date().toISOString(),
    };

    publish(order);
    console.log(`[OrdersService] Created: ${order.id}  product: ${order.product}  amount: ${order.amount}`);
    res.status(201).json({ message: 'Order received and queued', order });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;

async function start() {
  await setup();
  app.listen(PORT, () => console.log(`[OrdersService] Running on port ${PORT}`));
}

start().catch(err => {
  console.error('[OrdersService] Fatal:', err.message);
  process.exit(1);
});
