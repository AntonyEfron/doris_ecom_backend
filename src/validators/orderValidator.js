const { body, param } = require('express-validator');

const createOrderRules = [
  body('shippingAddressId').isMongoId().withMessage('Valid shippingAddressId is required'),
  body('billingAddressId')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('Invalid billingAddressId'),
  body('paymentMethod')
    .isIn(['cod', 'card', 'upi', 'netbanking', 'wallet'])
    .withMessage('paymentMethod must be cod, card, upi, netbanking, or wallet'),
  body('couponCode').optional({ values: 'falsy' }).trim().isString(),
  body('note').optional().trim().isLength({ max: 300 }),
];

const orderIdParamRule = [
  param('id').isMongoId().withMessage('Invalid order ID'),
];

const cancelOrderRules = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('reason').optional().trim().isLength({ max: 500 }),
];

const updateOrderStatusRules = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('status')
    .isIn(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'])
    .withMessage('Invalid order status'),
  body('note').optional().trim().isLength({ max: 300 }),
];

const updateOrderPaymentRules = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('status')
    .isIn(['pending', 'paid', 'failed', 'refunded'])
    .withMessage('Payment status must be pending, paid, failed, or refunded'),
  body('transactionId').optional().trim().isLength({ max: 120 }),
];

const updateOrderTrackingRules = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('carrier').trim().notEmpty().withMessage('Carrier is required'),
  body('trackingNumber').trim().notEmpty().withMessage('Tracking number is required'),
  body('url').optional().trim(),
];

module.exports = {
  createOrderRules,
  orderIdParamRule,
  cancelOrderRules,
  updateOrderStatusRules,
  updateOrderPaymentRules,
  updateOrderTrackingRules,
};
