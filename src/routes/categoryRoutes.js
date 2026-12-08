const express = require('express');
const categoryController = require('../controllers/categoryController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createCategoryRules,
  updateCategoryRules,
  categoryIdRule,
  reassignCategoryRules,
} = require('../validators/catalogValidator');

const router = express.Router();

router.get('/', categoryController.getAllCategories);
router.get('/:idOrSlug', categoryController.getCategory);

router.use(protect, restrictTo('admin'));
router.post('/', createCategoryRules, validate, categoryController.createCategory);
router.get('/:id/products', categoryIdRule, validate, categoryController.getCategoryProducts);
router.post('/:id/reassign', reassignCategoryRules, validate, categoryController.reassignCategoryProducts);
router.patch('/:id', updateCategoryRules, validate, categoryController.updateCategory);
router.delete('/:id', categoryIdRule, validate, categoryController.deleteCategory);

module.exports = router;
