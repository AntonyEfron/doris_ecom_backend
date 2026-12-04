const { body, param } = require('express-validator');

const createReviewRules = [
  param('productId').isMongoId().withMessage('Invalid product ID'),
  body('rating')
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be an integer between 1 and 5'),
  body('title').optional().trim().isLength({ max: 120 }),
  body('comment').optional().trim().isLength({ max: 2000 }),
  body('images').optional().isArray(),
];

const updateReviewRules = [
  param('id').isMongoId().withMessage('Invalid review ID'),
  body('rating')
    .optional()
    .isInt({ min: 1, max: 5 })
    .withMessage('Rating must be an integer between 1 and 5'),
  body('title').optional({ values: 'null' }).trim().isLength({ max: 120 }),
  body('comment').optional({ values: 'null' }).trim().isLength({ max: 2000 }),
  body('images').optional().isArray(),
];

const reviewIdParamRule = [
  param('id').isMongoId().withMessage('Invalid review ID'),
];

const approveReviewRules = [
  param('id').isMongoId().withMessage('Invalid review ID'),
  body('isApproved').isBoolean().withMessage('isApproved must be a boolean'),
];

module.exports = {
  createReviewRules,
  updateReviewRules,
  reviewIdParamRule,
  approveReviewRules,
};
