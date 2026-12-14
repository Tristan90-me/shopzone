const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Settings = require('../models/Settings');
const { nextOrderNumber } = require('../utils/orderNumber');

const MAX_QTY_PER_ITEM = 1000;

// An error whose message is safe to show the customer.
class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Validate the cart sent by the browser and merge duplicate products.
// Only product IDs and quantities are used; names and prices come from the DB.
function parseRequestedItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new OrderError(400, 'Order must have at least one item');
  }
  const quantities = new Map();
  for (const item of items) {
    const id = item?.product;
    const qty = Number(item?.quantity);
    if (!id || !mongoose.isValidObjectId(id)) {
      throw new OrderError(400, 'One of the items in your cart is no longer available. Please review your cart.');
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) {
      throw new OrderError(400, 'Invalid quantity in your cart');
    }
    const key = String(id);
    quantities.set(key, (quantities.get(key) || 0) + qty);
  }
  return quantities;
}

// POST /api/orders — place an order (public)
exports.placeOrder = async (req, res) => {
  try {
    const { customer, items, deliveryType, deliveryAddress, note } = req.body;

    if (!customer?.phone || !String(customer.phone).trim()) {
      return res.status(400).json({ message: 'Phone number is required' });
    }
    const tooLong = [
      [customer.name, 100, 'Name'],
      [customer.phone, 30, 'Phone number'],
      [deliveryAddress, 500, 'Delivery address'],
      [note, 1000, 'Order note'],
    ].find(([v, max]) => v != null && String(v).trim().length > max);
    if (tooLong) {
      return res.status(400).json({ message: `${tooLong[2]} must be at most ${tooLong[1]} characters` });
    }
    if (!['pickup', 'delivery'].includes(deliveryType)) {
      return res.status(400).json({ message: 'Delivery type is required' });
    }

    const quantities = parseRequestedItems(items);

    let deliveryFee = 0;
    if (deliveryType === 'delivery') {
      const settings = await Settings.findOne();
      deliveryFee = settings?.deliveryEnabled ? (settings.deliveryFee || 0) : 0;
    }

    let order;
    await mongoose.connection.transaction(async (session) => {
      const products = await Product.find({ _id: { $in: [...quantities.keys()] } })
        .session(session);
      const byId = new Map(products.map(p => [String(p._id), p]));

      const orderItems = [];
      for (const [id, qty] of quantities) {
        const product = byId.get(id);
        if (!product) {
          throw new OrderError(400, 'One of the items in your cart is no longer available. Please review your cart.');
        }

        // Reduce stock only if enough is left; the filter makes this atomic.
        const result = await Product.updateOne(
          { _id: product._id, stock: { $gte: qty } },
          { $inc: { stock: -qty } },
          { session }
        );
        if (result.modifiedCount !== 1) {
          const left = Math.max(product.stock, 0);
          throw new OrderError(409, left > 0
            ? `Only ${left} left of "${product.name}". Please update your cart.`
            : `"${product.name}" is out of stock. Please remove it from your cart.`);
        }

        orderItems.push({
          product: product._id,
          name: product.name,
          price: product.price,
          quantity: qty,
        });
      }

      const subtotal = orderItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const orderNumber = await nextOrderNumber(session);

      [order] = await Order.create([{
        orderNumber,
        customer: {
          name: String(customer.name || '').trim(),
          phone: String(customer.phone).trim(),
        },
        items: orderItems,
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        deliveryType,
        deliveryAddress: deliveryType === 'delivery' ? String(deliveryAddress || '').trim() : '',
        note: String(note || '').trim(),
        stockDeducted: true,
      }], { session });
    });

    res.status(201).json(order);
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error('Place order error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/orders — all orders (admin)
exports.getOrders = async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/orders/:id — single order (admin)
exports.getOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    res.json(order);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/orders/:id/status — update status (admin)
// Cancelling puts the order's stock back. A cancelled order cannot be reopened,
// because its stock may already have been sold to someone else.
exports.updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!Order.STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Order not found' });
    }

    let order;
    await mongoose.connection.transaction(async (session) => {
      order = await Order.findById(req.params.id).session(session);
      if (!order) throw new OrderError(404, 'Order not found');
      if (order.status === status) return;

      if (order.status === 'cancelled') {
        throw new OrderError(400, 'Cancelled orders cannot be reopened. Ask the customer to place a new order.');
      }

      if (status === 'cancelled' && order.stockDeducted) {
        for (const item of order.items) {
          if (!item.product) continue;
          // If the product was deleted since, there is nothing to restock.
          await Product.updateOne(
            { _id: item.product },
            { $inc: { stock: item.quantity } },
            { session }
          );
        }
        order.stockDeducted = false;
      }

      order.status = status;
      await order.save({ session });
    });

    res.json(order);
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error('Update order status error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};
