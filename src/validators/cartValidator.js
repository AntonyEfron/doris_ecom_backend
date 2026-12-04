const { body, param } = require('express-validator');

const addCartItemRules = [
  body('productId').isMongoId().withMessage('Valid productId is required'),
  body('variantId').optional({ values: 'null' }).isMongoId().withMessage('Invalid variantId'),
  body('quantity')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Quantity must be an integer between 1 and 100'),
];

const updateCartItemRules = [
  param('itemId').isMongoId().withMessage('Invalid cart item ID'),
  body('quantity')
    .isInt({ min: 1, max: 100 })
    .withMessage('Quantity must be an integer between 1 and 100'),
];

const cartItemIdParamRule = [
  param('itemId').isMongoId().withMessage('Invalid cart item ID'),
];

const applyCouponRules = [
  body('code').trim().notEmpty().withMessage('Coupon code is required'),
];

const wishlistProductParamRule = [
  param('productId').isMongoId().withMessage('Invalid product ID'),
];

const createCouponRules = [
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Coupon code is required')
    .isLength({ min: 3, max: 32 })
    .withMessage('Coupon code must be between 3 and 32 characters'),
  body('description').optional().trim().isLength({ max: 300 }),
  body('discountType')
    .isIn(['percentage', 'fixed'])
    .withMessage('discountType must be percentage or fixed'),
  body('discountValue')
    .isFloat({ gt: 0 })
    .withMessage('discountValue must be greater than 0'),
  body('maxDiscountAmount').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('minOrderAmount').optional().isFloat({ min: 0 }),
  body('startsAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid startsAt date'),
  body('expiresAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid expiresAt date'),
  body('usageLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('perUserLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('applicableCategories').optional().isArray(),
  body('applicableProducts').optional().isArray(),
  body('isActive').optional().isBoolean(),
];

const updateCouponRules = [
  param('id').isMongoId().withMessage('Invalid coupon ID'),
  body('code').optional().trim().isLength({ min: 3, max: 32 }),
  body('discountType').optional().isIn(['percentage', 'fixed']),
  body('discountValue').optional().isFloat({ gt: 0 }),
  body('maxDiscountAmount').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('minOrderAmount').optional().isFloat({ min: 0 }),
  body('startsAt').optional({ values: 'null' }).isISO8601(),
  body('expiresAt').optional({ values: 'null' }).isISO8601(),
  body('usageLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('perUserLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('isActive').optional().isBoolean(),
];

const couponIdParamRule = [
  param('id').isMongoId().withMessage('Invalid coupon ID'),
];

module.exports = {
  addCartItemRules,
  updateCartItemRules,
  cartItemIdParamRule,
  applyCouponRules,
  wishlistProductParamRule,
  createCouponRules,
  updateCouponRules,
  couponIdParamRule,
};
