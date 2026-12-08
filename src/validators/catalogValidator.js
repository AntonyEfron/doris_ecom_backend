const { body, param } = require('express-validator');

const createCategoryRules = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Category name is required')
    .isLength({ min: 2, max: 80 })
    .withMessage('Category name must be between 2 and 80 characters'),
  body('description').optional().trim().isLength({ max: 1000 }),
  body('image').optional().trim(),
  body('parent')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('Invalid parent category ID'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
  body('audience')
    .optional()
    .isIn(['men', 'women', 'unisex'])
    .withMessage('Audience must be men, women, or unisex'),
  body('sortOrder').optional().isInt().withMessage('sortOrder must be an integer'),
  body('seo.title').optional().trim().isLength({ max: 160 }),
  body('seo.description').optional().trim().isLength({ max: 320 }),
];

const updateCategoryRules = [
  param('id').isMongoId().withMessage('Invalid category ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Category name must be between 2 and 80 characters'),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('image').optional({ values: 'null' }).trim(),
  body('parent')
    .optional({ values: 'null' })
    .custom((val) => val === null || /^[a-f\d]{24}$/i.test(String(val)))
    .withMessage('Invalid parent category ID'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
  body('audience')
    .optional()
    .isIn(['men', 'women', 'unisex'])
    .withMessage('Audience must be men, women, or unisex'),
  body('sortOrder').optional().isInt().withMessage('sortOrder must be an integer'),
];

const categoryIdRule = [
  param('id').isMongoId().withMessage('Invalid category ID'),
];

const reassignCategoryRules = [
  param('id').isMongoId().withMessage('Invalid category ID'),
  body('deleteAfter').optional().isBoolean().withMessage('deleteAfter must be a boolean'),
  body('targetCategoryId')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('Invalid targetCategoryId'),
  body('reassignments').optional().isArray().withMessage('reassignments must be an array'),
  body('reassignments.*.productId')
    .optional()
    .isMongoId()
    .withMessage('Invalid productId in reassignments'),
  body('reassignments.*.targetCategoryId')
    .optional({ values: 'null' })
    .custom((val) => val === null || /^[a-f\d]{24}$/i.test(String(val)))
    .withMessage('Invalid targetCategoryId in reassignments'),
];

const createBrandRules = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Brand name is required')
    .isLength({ min: 2, max: 80 })
    .withMessage('Brand name must be between 2 and 80 characters'),
  body('logo').optional().trim(),
  body('description').optional().trim().isLength({ max: 1000 }),
  body('website').optional().trim(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
];

const updateBrandRules = [
  param('id').isMongoId().withMessage('Invalid brand ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Brand name must be between 2 and 80 characters'),
  body('logo').optional({ values: 'null' }).trim(),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }),
  body('website').optional({ values: 'null' }).trim(),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
];

const brandIdRule = [
  param('id').isMongoId().withMessage('Invalid brand ID'),
];

const createBannerRules = [
  body('title').trim().notEmpty().withMessage('Banner title is required').isLength({ max: 120 }),
  body('image').trim().notEmpty().withMessage('Banner image URL is required'),
  body('link').optional().trim(),
  body('position').optional().isIn(['hero', 'sidebar', 'promo', 'footer']),
  body('isActive').optional().isBoolean(),
  body('startsAt').optional().isISO8601().withMessage('Invalid startsAt date'),
  body('endsAt').optional().isISO8601().withMessage('Invalid endsAt date'),
];

const updateBannerRules = [
  param('id').isMongoId().withMessage('Invalid banner ID'),
  body('title').optional().trim().notEmpty().isLength({ max: 120 }),
  body('image').optional().trim().notEmpty(),
  body('link').optional({ values: 'null' }).trim(),
  body('position').optional().isIn(['hero', 'sidebar', 'promo', 'footer']),
  body('isActive').optional().isBoolean(),
  body('startsAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid startsAt date'),
  body('endsAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid endsAt date'),
];

const bannerIdRule = [
  param('id').isMongoId().withMessage('Invalid banner ID'),
];

module.exports = {
  createCategoryRules,
  updateCategoryRules,
  categoryIdRule,
  reassignCategoryRules,
  createBrandRules,
  updateBrandRules,
  brandIdRule,
  createBannerRules,
  updateBannerRules,
  bannerIdRule,
};
