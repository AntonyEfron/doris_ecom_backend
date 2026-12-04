const express = require('express');
const brandController = require('../controllers/brandController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createBrandRules,
  updateBrandRules,
  brandIdRule,
} = require('../validators/catalogValidator');

const router = express.Router();

router.get('/', brandController.getAllBrands);
router.get('/:idOrSlug', brandController.getBrand);

router.use(protect, restrictTo('admin'));
router.post('/', createBrandRules, validate, brandController.createBrand);
router.patch('/:id', updateBrandRules, validate, brandController.updateBrand);
router.delete('/:id', brandIdRule, validate, brandController.deleteBrand);

module.exports = router;
