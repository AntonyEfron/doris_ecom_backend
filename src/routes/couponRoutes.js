const express = require('express');
const couponController = require('../controllers/couponController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  applyCouponRules,
  createCouponRules,
  updateCouponRules,
  couponIdParamRule,
} = require('../validators/cartValidator');

const router = express.Router();

router.use(protect);

router.post('/validate', applyCouponRules, validate, couponController.validateCoupon);

router.use(restrictTo('admin'));
router.get('/', couponController.getAllCoupons);
router.post('/', createCouponRules, validate, couponController.createCoupon);
router.get('/:id', couponIdParamRule, validate, couponController.getCoupon);
router.patch('/:id', updateCouponRules, validate, couponController.updateCoupon);
router.delete('/:id', couponIdParamRule, validate, couponController.deleteCoupon);

module.exports = router;
