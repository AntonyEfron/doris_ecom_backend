const express = require('express');
const giveawayController = require('../controllers/giveawayController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  campaignIdParamRule,
  drawMilestoneRules,
  createGiveawayRules,
  updateGiveawayRules,
  createInStoreTicketRules,
  voidTicketRules,
  counterLookupRules,
} = require('../validators/giveawayValidator');

const router = express.Router();

// Public live campaign & progress bar
router.get('/active', giveawayController.getActiveGiveaway);

// Authenticated customer tickets
router.use(protect);
router.get('/my-tickets', giveawayController.getMyGiveawayTickets);

// Admin campaign management, in-store counter issuance & draws
router.use(restrictTo('admin'));
router.get('/counter/customer', counterLookupRules, validate, giveawayController.lookupCounterCustomer);
router.get('/counter/summary', giveawayController.getCounterSummary);
router.patch('/tickets/:ticketId/void', voidTicketRules, validate, giveawayController.voidGiveawayTicket);
router.get('/', giveawayController.getAllGiveaways);
router.post('/', createGiveawayRules, validate, giveawayController.createGiveaway);
router.patch('/:id', updateGiveawayRules, validate, giveawayController.updateGiveaway);
router.get('/:id/tickets', campaignIdParamRule, validate, giveawayController.getCampaignTickets);
router.post(
  '/:id/tickets/in-store',
  createInStoreTicketRules,
  validate,
  giveawayController.createInStoreTicket
);
router.post(
  '/:id/milestones/:milestoneId/draw',
  drawMilestoneRules,
  validate,
  giveawayController.drawMilestone
);

module.exports = router;
