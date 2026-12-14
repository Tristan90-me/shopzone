const Counter = require('../models/Counter');
const Order = require('../models/Order');

const COUNTER_ID = 'order';

function formatOrderNumber(seq) {
  return 'ORD-' + String(seq).padStart(4, '0');
}

// Create the order counter if it does not exist yet, starting from the highest
// existing order number so numbering continues where the old scheme left off.
// Safe to call on every startup: it never lowers an existing counter.
async function ensureOrderCounter() {
  const orders = await Order.find({}, { orderNumber: 1 }).lean();
  let highest = 0;
  for (const o of orders) {
    const n = parseInt(String(o.orderNumber || '').replace(/^ORD-/, ''), 10);
    if (Number.isFinite(n) && n > highest) highest = n;
  }
  await Counter.updateOne(
    { _id: COUNTER_ID },
    { $max: { seq: highest } },
    { upsert: true }
  );
}

// Atomically reserve the next order number. Pass the transaction session so
// the increment is rolled back if the order is not created.
async function nextOrderNumber(session) {
  const counter = await Counter.findOneAndUpdate(
    { _id: COUNTER_ID },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, session }
  );
  return formatOrderNumber(counter.seq);
}

module.exports = { ensureOrderCounter, nextOrderNumber, formatOrderNumber };
