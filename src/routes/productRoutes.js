const express = require('express');
const productController = require('../controllers/productController');
const variantController = require('../controllers/variantController');
const reviewController = require('../controllers/reviewController');
const { protect, optionalAuth, restrictTo } = require('../middleware/auth');
const upload = require('../middleware/upload');
const validate = require('../middleware/validate');
const {
  createProductRules,
  updateProductRules,
  productIdParamRule,
  bulkDeleteProductsRules,
  productIdNestedRule,
  stockAdjustRules,
  createVariantRules,
  bulkVariantsRules,
} = require('../validators/productValidator');
const { createReviewRules } = require('../validators/reviewValidator');

const router = express.Router();

// Public routes (featured must come before :idOrSlug)
router.get('/featured', productController.getFeaturedProducts);
router.get('/', optionalAuth, productController.getAllProducts);
router.get('/:id/related', productIdParamRule, validate, productController.getRelatedProducts);
router.get('/:idOrSlug', productController.getProduct);

// Nested variant routes under /products/:productId/variants
router.get('/:productId/variants', productIdNestedRule, validate, variantController.getProductVariants);
router.post(
  '/:productId/variants/bulk',
  protect,
  restrictTo('admin', 'vendor'),
  bulkVariantsRules,
  validate,
  variantController.bulkGenerateVariants
);
router.post(
  '/:productId/variants',
  protect,
  restrictTo('admin', 'vendor'),
  createVariantRules,
  validate,
  variantController.createVariant
);

// Nested review routes under /products/:productId/reviews
router.get('/:productId/reviews', productIdNestedRule, validate, reviewController.getProductReviews);
router.post(
  '/:productId/reviews',
  protect,
  createReviewRules,
  validate,
  reviewController.createReview
);

// Admin / Vendor product management
router.use(protect, restrictTo('admin', 'vendor'));
router.post('/ai-analyze', upload.any(), productController.analyzeProductAi);
router.post('/bulk-delete', bulkDeleteProductsRules, validate, productController.bulkDeleteProducts);
router.post('/', createProductRules, validate, productController.createProduct);
router.patch('/:id', updateProductRules, validate, productController.updateProduct);
router.delete('/:id', productIdParamRule, validate, productController.deleteProduct);
router.patch('/:id/stock', stockAdjustRules, validate, productController.adjustProductStock);

module.exports = router;
