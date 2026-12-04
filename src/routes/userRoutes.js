const express = require('express');
const userController = require('../controllers/userController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  userIdParamRule,
  updateUserAdminRules,
  createAddressRules,
  updateAddressRules,
  addressIdParamRule,
} = require('../validators/userValidator');

const router = express.Router();

router.use(protect);

// Customer self-service address endpoints (must precede /:id)
router.get('/me/addresses', userController.getMyAddresses);
router.post('/me/addresses', createAddressRules, validate, userController.createMyAddress);
router.get('/me/addresses/:id', addressIdParamRule, validate, userController.getMyAddress);
router.patch('/me/addresses/:id', updateAddressRules, validate, userController.updateMyAddress);
router.delete('/me/addresses/:id', addressIdParamRule, validate, userController.deleteMyAddress);
router.patch('/me/addresses/:id/default', addressIdParamRule, validate, userController.setDefaultAddress);

// Admin user endpoints
router.use(restrictTo('admin'));
router.get('/', userController.getAllUsers);
router.get('/:id', userIdParamRule, validate, userController.getUser);
router.patch('/:id', updateUserAdminRules, validate, userController.updateUser);
router.delete('/:id', userIdParamRule, validate, userController.deactivateUser);

module.exports = router;
