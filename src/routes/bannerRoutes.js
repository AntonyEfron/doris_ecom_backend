const express = require('express');
const bannerController = require('../controllers/bannerController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createBannerRules,
  updateBannerRules,
  bannerIdRule,
} = require('../validators/catalogValidator');

const router = express.Router();

router.get('/', bannerController.getAllBanners);

router.use(protect, restrictTo('admin'));
router.post('/', createBannerRules, validate, bannerController.createBanner);
router.patch('/:id', updateBannerRules, validate, bannerController.updateBanner);
router.delete('/:id', bannerIdRule, validate, bannerController.deleteBanner);

module.exports = router;
