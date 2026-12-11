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

const createGuestOrderRules = [
  body('items').isArray({ min: 1 }).withMessage('Order must contain at least one item'),
  body('items.*.productId').isMongoId().withMessage('Valid productId is required'),
  body('items.*.variantId').optional({ values: 'null' }).isMongoId(),
  body('items.*.quantity').isInt({ min: 1, max: 100 }),
  body('email').optional({ values: 'falsy' }).trim().isEmail().withMessage('Valid email is required'),
  body('shippingAddress.fullName').trim().notEmpty().withMessage('Full name is required'),
  body('shippingAddress.phone').trim().notEmpty().withMessage('Phone number is required'),
  body('shippingAddress.line1').trim().notEmpty().withMessage('Address line 1 is required'),
  body('shippingAddress.line2').optional().trim(),
  body('shippingAddress.city').trim().notEmpty().withMessage('City is required'),
  body('shippingAddress.state').trim().notEmpty().withMessage('State is required'),
  body('shippingAddress.postalCode').trim().notEmpty().withMessage('Postal code is required'),
  body('shippingAddress.country').optional().trim().notEmpty(),
  body('paymentMethod')
    .isIn(['cod', 'card', 'upi', 'netbanking', 'wallet'])
    .withMessage('paymentMethod must be cod, card, upi, netbanking, or wallet'),
  body('couponCode').optional({ values: 'falsy' }).trim().isString(),
  body('note').optional().trim().isLength({ max: 300 }),
];

module.exports = {
  createOrderRules,
  createGuestOrderRules,
  orderIdParamRule,
  cancelOrderRules,
  updateOrderStatusRules,
  updateOrderPaymentRules,
  updateOrderTrackingRules,
};
