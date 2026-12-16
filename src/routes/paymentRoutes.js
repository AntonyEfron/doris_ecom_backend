const express = require('express');
const { body } = require('express-validator');
const paymentController = require('../controllers/paymentController');
const { optionalAuth } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();

const createRazorpayOrderRules = [
  body('orderId').optional({ values: 'null' }).isMongoId().withMessage('Invalid orderId'),
  body('items').optional().isArray({ min: 1 }).withMessage('items must be a non-empty array'),
  body('items.*.productId').optional().notEmpty().withMessage('productId is required'),
  body('items.*.quantity').optional().isInt({ min: 1 }).withMessage('quantity must be >= 1'),
  body('couponCode').optional({ values: 'falsy' }).isString(),
];

const verifyRazorpayRules = [
  body('razorpay_order_id').trim().notEmpty().withMessage('razorpay_order_id is required'),
  body('razorpay_payment_id').trim().notEmpty().withMessage('razorpay_payment_id is required'),
  body('razorpay_signature').trim().notEmpty().withMessage('razorpay_signature is required'),
  body('orderId').optional({ values: 'null' }).isMongoId().withMessage('Invalid orderId'),
];

router.post(
  '/razorpay/create-order',
  optionalAuth,
  createRazorpayOrderRules,
  validate,
  paymentController.createRazorpayOrder
);

router.post(
  '/razorpay/verify',
  optionalAuth,
  verifyRazorpayRules,
  validate,
  paymentController.verifyRazorpayPayment
);

router.post('/razorpay/webhook', paymentController.handleRazorpayWebhook);

module.exports = router;
