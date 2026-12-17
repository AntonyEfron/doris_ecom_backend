const { body, param } = require('express-validator');

const isSafeImageUrl = (val) => {
  const url = String(val || '').trim();
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const imageArrayRules = [
  body('images').optional().isArray().withMessage('Images must be an array'),
  body('images.*.url')
    .trim()
    .custom(isSafeImageUrl)
    .withMessage('Each image URL must be a valid http(s) URL or /path'),
];

const createProductRules = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required')
    .isLength({ min: 2, max: 180 })
    .withMessage('Product name must be between 2 and 180 characters'),
  body('description').trim().notEmpty().withMessage('Product description is required'),
  body('shortDescription').optional().trim().isLength({ max: 500 }),
  body('category').isMongoId().withMessage('Valid category ID is required'),
  body('subCategory').optional({ values: 'null' }).isMongoId().withMessage('Invalid subCategory ID'),
  body('brand').optional({ values: 'null' }).isMongoId().withMessage('Invalid brand ID'),
  body('basePrice')
    .isFloat({ min: 0 })
    .withMessage('Base price must be a non-negative number'),
  body('salePrice')
    .optional({ values: 'null' })
    .isFloat({ min: 0 })
    .withMessage('Sale price must be a non-negative number'),
  body('currency').optional().trim().isLength({ min: 3, max: 3 }),
  body('sku').optional({ values: 'falsy' }).trim(),
  body('stock').optional().isInt({ min: 0 }).withMessage('Stock must be a non-negative integer'),
  body('lowStockThreshold')
    .optional()
    .isInt({ min: 0 })
    .withMessage('Low stock threshold must be a non-negative integer'),
  body('status')
    .optional()
    .isIn(['draft', 'active', 'archived'])
    .withMessage('Status must be draft, active, or archived'),
  body('gender')
    .optional()
    .isIn(['men', 'women', 'unisex'])
    .withMessage('Gender must be men, women, or unisex'),
  body('isFeatured').optional().isBoolean(),
  body('isActive').optional().isBoolean(),
  body('options').optional().isArray().withMessage('Options must be an array'),
  body('tags').optional().isArray().withMessage('Tags must be an array'),
  body('attributes').optional().isArray().withMessage('Attributes must be an array'),
  ...imageArrayRules,
];

const updateProductRules = [
  param('id').isMongoId().withMessage('Invalid product ID'),
  body('name').optional().trim().isLength({ min: 2, max: 180 }),
  body('description').optional().trim().notEmpty(),
  body('category').optional().isMongoId().withMessage('Invalid category ID'),
  body('subCategory').optional({ values: 'null' }).isMongoId().withMessage('Invalid subCategory ID'),
  body('brand').optional({ values: 'null' }).isMongoId().withMessage('Invalid brand ID'),
  body('basePrice').optional().isFloat({ min: 0 }),
  body('salePrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('stock').optional().isInt({ min: 0 }),
  body('lowStockThreshold').optional().isInt({ min: 0 }),
  body('status').optional().isIn(['draft', 'active', 'archived']),
  body('gender').optional().isIn(['men', 'women', 'unisex']),
  body('isFeatured').optional().isBoolean(),
  body('isActive').optional().isBoolean(),
  ...imageArrayRules,
];

const productIdParamRule = [
  param('id').isMongoId().withMessage('Invalid product ID'),
];

const bulkDeleteProductsRules = [
  body('ids')
    .isArray({ min: 1 })
    .withMessage('ids must be a non-empty array of product IDs'),
  body('ids.*').isMongoId().withMessage('Each ID in ids must be a valid product ID'),
  body('mode')
    .optional()
    .isIn(['archive', 'delete'])
    .withMessage('mode must be archive or delete'),
];

const productIdNestedRule = [
  param('productId').isMongoId().withMessage('Invalid product ID'),
];

const stockAdjustRules = [
  param('id').isMongoId().withMessage('Invalid ID'),
  body('change')
    .optional()
    .isInt()
    .withMessage('change must be an integer'),
  body('stock')
    .optional()
    .isInt({ min: 0 })
    .withMessage('stock must be a non-negative integer'),
  body('reason')
    .optional()
    .isIn(['manual', 'restock', 'return'])
    .withMessage('Reason must be manual, restock, or return'),
  body('note').optional().trim().isLength({ max: 300 }),
];

const createVariantRules = [
  param('productId').isMongoId().withMessage('Invalid product ID'),
  body('sku').trim().notEmpty().withMessage('Variant SKU is required'),
  body('optionValues')
    .isArray({ min: 1 })
    .withMessage('optionValues must be a non-empty array'),
  body('optionValues.*.name').trim().notEmpty().withMessage('Option name is required'),
  body('optionValues.*.value').trim().notEmpty().withMessage('Option value is required'),
  body('price').isFloat({ min: 0 }).withMessage('Variant price must be a non-negative number'),
  body('salePrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('stock').optional().isInt({ min: 0 }).withMessage('Stock must be a non-negative integer'),
  body('isActive').optional().isBoolean(),
];

const bulkVariantsRules = [
  param('productId').isMongoId().withMessage('Invalid product ID'),
  body('price').optional().isFloat({ min: 0 }).withMessage('Price must be non-negative'),
  body('salePrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('stock').optional().isInt({ min: 0 }).withMessage('Stock must be a non-negative integer'),
  body('skuPrefix').optional().trim().notEmpty(),
];

const updateVariantRules = [
  param('id').isMongoId().withMessage('Invalid variant ID'),
  body('sku').optional().trim().notEmpty(),
  body('price').optional().isFloat({ min: 0 }),
  body('salePrice').optional({ values: 'null' }).isFloat({ min: 0 }),
  body('stock').optional().isInt({ min: 0 }),
  body('isActive').optional().isBoolean(),
];

const variantIdParamRule = [
  param('id').isMongoId().withMessage('Invalid variant ID'),
];

module.exports = {
  createProductRules,
  updateProductRules,
  productIdParamRule,
  bulkDeleteProductsRules,
  productIdNestedRule,
  stockAdjustRules,
  createVariantRules,
  bulkVariantsRules,
  updateVariantRules,
  variantIdParamRule,
};
