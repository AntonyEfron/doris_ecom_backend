const express = require('express');
const giveawayController = require('../controllers/giveawayController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  campaignIdParamRule,
  drawMilestoneRules,
  createGiveawayRules,
  updateGiveawayRules,
} = require('../validators/giveawayValidator');

const router = express.Router();

// Public live campaign & progress bar
router.get('/active', giveawayController.getActiveGiveaway);

// Authenticated customer tickets
router.use(protect);
router.get('/my-tickets', giveawayController.getMyGiveawayTickets);

// Admin campaign management & draws
router.use(restrictTo('admin'));
router.get('/', giveawayController.getAllGiveaways);
router.post('/', createGiveawayRules, validate, giveawayController.createGiveaway);
router.patch('/:id', updateGiveawayRules, validate, giveawayController.updateGiveaway);
router.get('/:id/tickets', campaignIdParamRule, validate, giveawayController.getCampaignTickets);
router.post(
  '/:id/milestones/:milestoneId/draw',
  drawMilestoneRules,
  validate,
  giveawayController.drawMilestone
);

module.exports = router;
