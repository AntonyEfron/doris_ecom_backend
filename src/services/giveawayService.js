const crypto = require('crypto');
const GiveawayCampaign = require('../models/GiveawayCampaign');
const GiveawayTicket = require('../models/GiveawayTicket');
const AppError = require('../utils/AppError');

/**
 * Find the currently active giveaway campaign (within optional startsAt/endsAt window).
 */
async function getActiveCampaign(now = new Date()) {
  return GiveawayCampaign.findOne({
    isActive: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] },
    ],
  }).sort({ createdAt: -1 });
}

/**
 * Update any pending milestones whose targetCount has been reached by active tickets.
 */
async function syncCampaignMilestones(campaign) {
  const activeCount = await GiveawayTicket.countDocuments({
    campaign: campaign._id,
    status: 'active',
  });

  let changed = false;
  const now = new Date();
  for (const milestone of campaign.milestones) {
    if (milestone.status === 'pending' && activeCount >= milestone.targetCount) {
      milestone.status = 'reached';
      milestone.reachedAt = now;
      changed = true;
    }
  }

  if (changed) {
    await campaign.save();
  }

  return activeCount;
}

/**
 * Issue 1 giveaway ticket when an order is delivered and meets minOrderAmount (incl. tax).
 */
async function issueTicketForDeliveredOrder(order) {
  const campaign = await getActiveCampaign(new Date());
  if (!campaign) return null;

  const orderTotal = Number(order?.pricing?.total || 0);
  if (orderTotal < Number(campaign.minOrderAmount || 0)) {
    return null;
  }

  const existing = await GiveawayTicket.findOne({
    campaign: campaign._id,
    order: order._id,
  });
  if (existing) return existing;

  const ticket = await GiveawayTicket.create({
    campaign: campaign._id,
    user: order.user || null,
    customerName: order.shippingAddress?.fullName || '',
    customerEmail: order.customerEmail || '',
    customerPhone: order.shippingAddress?.phone || '',
    order: order._id,
    orderNumber: order.orderNumber,
    orderTotal,
    status: 'active',
    issuedAt: new Date(),
  });

  await syncCampaignMilestones(campaign);
  return ticket;
}

/**
 * Void any active giveaway tickets linked to an order (e.g. on cancellation or return).
 */
async function voidTicketsForOrder(orderId, reason = 'Order cancelled or returned') {
  const res = await GiveawayTicket.updateMany(
    { order: orderId, status: 'active' },
    {
      $set: {
        status: 'voided',
        voidedAt: new Date(),
        voidReason: reason,
      },
    }
  );
  return res.modifiedCount || 0;
}

/**
 * Draw a random winner for a reached milestone, excluding users who already won
 * another milestone in the same campaign.
 */
async function drawMilestoneWinner({ campaignId, milestoneId }) {
  const campaign = await GiveawayCampaign.findById(campaignId);
  if (!campaign) {
    throw new AppError('Giveaway campaign not found', 404);
  }

  const milestone = campaign.milestones.id(milestoneId);
  if (!milestone) {
    throw new AppError('Milestone not found', 404);
  }

  if (milestone.status === 'drawn') {
    throw new AppError('A winner has already been drawn for this milestone', 400);
  }

  const activeCount = await syncCampaignMilestones(campaign);
  if (activeCount < milestone.targetCount && milestone.status !== 'reached') {
    throw new AppError(
      `Milestone requires ${milestone.targetCount} active coupons (currently ${activeCount})`,
      400
    );
  }

  const drawnMilestones = campaign.milestones.filter(
    (m) => m.status === 'drawn' && m.winnerTicket
  );
  const excludedUserIds = drawnMilestones
    .map((m) => m.winnerUser)
    .filter(Boolean);

  const prevWinnerTickets = drawnMilestones.length
    ? await GiveawayTicket.find({
        _id: { $in: drawnMilestones.map((m) => m.winnerTicket) },
      }).select('customerEmail customerPhone')
    : [];
  const excludedEmails = prevWinnerTickets
    .map((t) => t.customerEmail)
    .filter(Boolean);
  const excludedPhones = prevWinnerTickets
    .map((t) => t.customerPhone)
    .filter(Boolean);

  const eligibleFilter = {
    campaign: campaign._id,
    status: 'active',
    ...(excludedUserIds.length > 0 ? { user: { $nin: excludedUserIds } } : {}),
    ...(excludedEmails.length > 0 ? { customerEmail: { $nin: excludedEmails } } : {}),
    ...(excludedPhones.length > 0 ? { customerPhone: { $nin: excludedPhones } } : {}),
  };

  const eligibleCount = await GiveawayTicket.countDocuments(eligibleFilter);
  if (eligibleCount === 0) {
    throw new AppError(
      'No eligible tickets available for this draw (all active ticket holders may have already won)',
      400
    );
  }

  const randomOffset = crypto.randomInt(eligibleCount);
  const winnerTicket = await GiveawayTicket.findOne(eligibleFilter)
    .skip(randomOffset)
    .populate('user', 'name email phone');

  if (!winnerTicket) {
    throw new AppError('Failed to select a winning ticket', 500);
  }

  milestone.status = 'drawn';
  milestone.drawnAt = new Date();
  milestone.winnerTicket = winnerTicket._id;
  milestone.winnerUser = winnerTicket.user?._id || winnerTicket.user || null;

  await campaign.save();

  return { campaign, milestone, winnerTicket };
}

module.exports = {
  getActiveCampaign,
  syncCampaignMilestones,
  issueTicketForDeliveredOrder,
  voidTicketsForOrder,
  drawMilestoneWinner,
};
