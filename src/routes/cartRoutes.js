const express = require('express');
const cartController = require('../controllers/cartController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  addCartItemRules,
  updateCartItemRules,
  cartItemIdParamRule,
  applyCouponRules,
} = require('../validators/cartValidator');

const router = express.Router();

router.use(protect);

router.get('/', cartController.getCart);
router.delete('/', cartController.clearCart);
router.post('/items', addCartItemRules, validate, cartController.addItemToCart);
router.patch('/items/:itemId', updateCartItemRules, validate, cartController.updateCartItem);
router.delete('/items/:itemId', cartItemIdParamRule, validate, cartController.removeCartItem);
router.post('/coupon', applyCouponRules, validate, cartController.applyCouponToCart);
router.delete('/coupon', cartController.removeCouponFromCart);

module.exports = router;
