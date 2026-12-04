const express = require('express');
const variantController = require('../controllers/variantController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  updateVariantRules,
  variantIdParamRule,
  stockAdjustRules,
} = require('../validators/productValidator');

const router = express.Router();

router.use(protect, restrictTo('admin', 'vendor'));

router.patch('/:id', updateVariantRules, validate, variantController.updateVariant);
router.delete('/:id', variantIdParamRule, validate, variantController.deleteVariant);
router.patch('/:id/stock', stockAdjustRules, validate, variantController.adjustVariantStock);

module.exports = router;
