const express = require('express');
const categoryController = require('../controllers/categoryController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createCategoryRules,
  updateCategoryRules,
  categoryIdRule,
} = require('../validators/catalogValidator');

const router = express.Router();

router.get('/', categoryController.getAllCategories);
router.get('/:idOrSlug', categoryController.getCategory);

router.use(protect, restrictTo('admin'));
router.post('/', createCategoryRules, validate, categoryController.createCategory);
router.patch('/:id', updateCategoryRules, validate, categoryController.updateCategory);
router.delete('/:id', categoryIdRule, validate, categoryController.deleteCategory);

module.exports = router;
