const { body, param } = require('express-validator');

const userIdParamRule = [
  param('id').isMongoId().withMessage('Invalid user ID'),
];

const updateUserAdminRules = [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Name must be between 2 and 80 characters'),
  body('role')
    .optional()
    .isIn(['customer', 'admin', 'vendor'])
    .withMessage('Role must be customer, admin, or vendor'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean'),
  body('isEmailVerified')
    .optional()
    .isBoolean()
    .withMessage('isEmailVerified must be a boolean'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Phone number cannot exceed 20 characters'),
];

const createAddressRules = [
  body('fullName')
    .trim()
    .notEmpty()
    .withMessage('Full name is required')
    .isLength({ max: 100 })
    .withMessage('Full name cannot exceed 100 characters'),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .isLength({ max: 20 })
    .withMessage('Phone number cannot exceed 20 characters'),
  body('line1').trim().notEmpty().withMessage('Address line 1 is required'),
  body('line2').optional().trim().isLength({ max: 200 }),
  body('city').trim().notEmpty().withMessage('City is required'),
  body('state').trim().notEmpty().withMessage('State is required'),
  body('postalCode').trim().notEmpty().withMessage('Postal code is required'),
  body('country').optional().trim().notEmpty().withMessage('Country cannot be empty'),
  body('type')
    .optional()
    .isIn(['home', 'work', 'other'])
    .withMessage('Type must be home, work, or other'),
  body('isDefault').optional().isBoolean().withMessage('isDefault must be a boolean'),
];

const updateAddressRules = [
  param('id').isMongoId().withMessage('Invalid address ID'),
  body('fullName').optional().trim().notEmpty().withMessage('Full name cannot be empty'),
  body('phone').optional().trim().notEmpty().withMessage('Phone cannot be empty'),
  body('line1').optional().trim().notEmpty().withMessage('Address line 1 cannot be empty'),
  body('line2').optional({ values: 'null' }).trim(),
  body('city').optional().trim().notEmpty().withMessage('City cannot be empty'),
  body('state').optional().trim().notEmpty().withMessage('State cannot be empty'),
  body('postalCode').optional().trim().notEmpty().withMessage('Postal code cannot be empty'),
  body('country').optional().trim().notEmpty().withMessage('Country cannot be empty'),
  body('type')
    .optional()
    .isIn(['home', 'work', 'other'])
    .withMessage('Type must be home, work, or other'),
  body('isDefault').optional().isBoolean().withMessage('isDefault must be a boolean'),
];

const addressIdParamRule = [
  param('id').isMongoId().withMessage('Invalid address ID'),
];

module.exports = {
  userIdParamRule,
  updateUserAdminRules,
  createAddressRules,
  updateAddressRules,
  addressIdParamRule,
};
