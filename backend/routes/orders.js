const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { orderLimiter } = require('../middleware/rateLimit');
const {
  placeOrder, getOrders, getOrder, updateOrderStatus
} = require('../controllers/orderController');

router.post('/', orderLimiter, placeOrder);
router.get('/', auth, getOrders);
router.get('/:id', auth, getOrder);
router.patch('/:id/status', auth, updateOrderStatus);

module.exports = router;