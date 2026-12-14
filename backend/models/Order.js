const mongoose = require('mongoose');

const ORDER_STATUSES = ['pending', 'ready', 'delivered', 'pickedup', 'cancelled'];

const orderItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: false },
  name: String,
  price: Number,
  quantity: { type: Number, required: true },
});

const orderSchema = new mongoose.Schema({
  // Assigned by the order controller from the 'order' counter (see utils/orderNumber.js)
  orderNumber: { type: String, unique: true, required: true },
  customer: {
    phone: { type: String, required: true },
    name: { type: String, default: '' },
  },
  items: [orderItemSchema],
  subtotal: { type: Number, required: true },
  deliveryFee: { type: Number, default: 0 },
  total: { type: Number, required: true },
  deliveryType: {
    type: String,
    enum: ['pickup', 'delivery'],
    required: true,
  },
  deliveryAddress: { type: String, default: '' },
  note: { type: String, default: '' },
  status: {
    type: String,
    enum: ORDER_STATUSES,
    default: 'pending',
  },
  // True when placing this order reduced product stock. Orders placed before
  // stock tracking existed are false, so cancelling them must not add stock back.
  stockDeducted: { type: Boolean, default: false },
}, { timestamps: true });

const Order = mongoose.model('Order', orderSchema);
Order.STATUSES = ORDER_STATUSES;

module.exports = Order;
