const express = require('express');
const orderController = require('../controllers/orderController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createOrderRules,
  createGuestOrderRules,
  orderIdParamRule,
  cancelOrderRules,
  updateOrderStatusRules,
  updateOrderPaymentRules,
  updateOrderTrackingRules,
} = require('../validators/orderValidator');

const router = express.Router();

// Public guest checkout, pricing preview & order tracking
router.post('/guest', createGuestOrderRules, validate, orderController.createGuestOrder);
router.post('/preview', orderController.previewGuestOrder);
router.get('/track', orderController.trackOrders);

router.use(protect);

// Admin stats & listing (must precede /:id)
router.get('/stats', restrictTo('admin'), orderController.getOrderStats);
router.get('/my', orderController.getMyOrders);
router.post('/', createOrderRules, validate, orderController.createOrder);
router.get('/', restrictTo('admin'), orderController.getAllOrders);

router.get('/:id', orderIdParamRule, validate, orderController.getOrder);
router.patch('/:id/cancel', cancelOrderRules, validate, orderController.cancelOrder);

router.use(restrictTo('admin'));
router.patch('/:id/status', updateOrderStatusRules, validate, orderController.updateOrderStatus);
router.patch('/:id/payment', updateOrderPaymentRules, validate, orderController.updateOrderPayment);
router.patch('/:id/tracking', updateOrderTrackingRules, validate, orderController.updateOrderTracking);

module.exports = router;
