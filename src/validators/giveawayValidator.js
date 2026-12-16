const { body, param, query } = require('express-validator');

const campaignIdParamRule = [
  param('id').isMongoId().withMessage('Invalid giveaway campaign ID'),
];

const ticketIdParamRule = [
  param('ticketId').isMongoId().withMessage('Invalid giveaway coupon ID'),
];

const drawMilestoneRules = [
  param('id').isMongoId().withMessage('Invalid giveaway campaign ID'),
  param('milestoneId').isMongoId().withMessage('Invalid milestone ID'),
];

const createInStoreTicketRules = [
  param('id').isMongoId().withMessage('Invalid giveaway campaign ID'),
  body('customerPhone')
    .trim()
    .notEmpty()
    .withMessage('Customer phone number is required')
    .custom((val) => String(val).replace(/\D/g, '').length >= 6)
    .withMessage('Enter a valid phone number (at least 6 digits)'),
  body('billAmount')
    .isFloat({ min: 1 })
    .withMessage('Bill amount must be a valid positive number'),
  body('customerName').optional().trim().isLength({ max: 120 }),
  body('customerEmail')
    .optional({ values: 'falsy' })
    .trim()
    .isEmail()
    .withMessage('Invalid email address'),
  body('billNumber').optional().trim().isLength({ max: 60 }),
  body('notes').optional().trim().isLength({ max: 240 }),
];

const voidTicketRules = [
  param('ticketId').isMongoId().withMessage('Invalid giveaway coupon ID'),
  body('reason').optional().trim().isLength({ max: 200 }),
];

const counterLookupRules = [
  query('phone').optional().trim().isLength({ max: 30 }),
];

const createGiveawayRules = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Campaign title is required')
    .isLength({ max: 160 }),
  body('description').optional().trim().isLength({ max: 500 }),
  body('minOrderAmount')
    .isFloat({ min: 0 })
    .withMessage('Minimum order amount must be >= 0'),
  body('milestones')
    .isArray({ min: 1 })
    .withMessage('At least one milestone is required'),
  body('milestones.*.targetCount')
    .isInt({ min: 1 })
    .withMessage('Each milestone targetCount must be an integer >= 1'),
  body('milestones.*.prizeName')
    .trim()
    .notEmpty()
    .withMessage('Each milestone requires a prizeName'),
  body('milestones.*.title').optional().trim().isLength({ max: 120 }),
  body('startsAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid startsAt date'),
  body('endsAt').optional({ values: 'null' }).isISO8601().withMessage('Invalid endsAt date'),
  body('isActive').optional().isBoolean(),
];

const updateGiveawayRules = [
  param('id').isMongoId().withMessage('Invalid giveaway campaign ID'),
  body('title').optional().trim().notEmpty().isLength({ max: 160 }),
  body('description').optional().trim().isLength({ max: 500 }),
  body('minOrderAmount').optional().isFloat({ min: 0 }),
  body('milestones').optional().isArray({ min: 1 }),
  body('milestones.*.targetCount').optional().isInt({ min: 1 }),
  body('milestones.*.prizeName').optional().trim().notEmpty(),
  body('milestones.*.title').optional().trim().isLength({ max: 120 }),
  body('startsAt').optional({ values: 'null' }).isISO8601(),
  body('endsAt').optional({ values: 'null' }).isISO8601(),
  body('isActive').optional().isBoolean(),
];

module.exports = {
  campaignIdParamRule,
  ticketIdParamRule,
  drawMilestoneRules,
  createGiveawayRules,
  updateGiveawayRules,
  createInStoreTicketRules,
  voidTicketRules,
  counterLookupRules,
};
