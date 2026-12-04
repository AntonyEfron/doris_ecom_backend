const express = require('express');
const wishlistController = require('../controllers/wishlistController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { wishlistProductParamRule } = require('../validators/cartValidator');

const router = express.Router();

router.use(protect);

router.get('/', wishlistController.getWishlist);
router.post('/:productId', wishlistProductParamRule, validate, wishlistController.addToWishlist);
router.delete('/:productId', wishlistProductParamRule, validate, wishlistController.removeFromWishlist);

module.exports = router;
