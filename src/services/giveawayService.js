const crypto = require('crypto');
const GiveawayCampaign = require('../models/GiveawayCampaign');
const GiveawayTicket = require('../models/GiveawayTicket');
const Order = require('../models/Order');
const User = require('../models/User');
const AppError = require('../utils/AppError');

let indexMigrationPromise = null;

/**
 * Ensure partial unique indexes exist on GiveawayTicket (dropping the legacy
 * non-partial { campaign, order } unique index if present so in-store tickets
 * with order=null are permitted in both dev and production).
 */
async function ensureGiveawayTicketIndexes() {
  if (!indexMigrationPromise) {
    indexMigrationPromise = (async () => {
      try {
        const indexes = await GiveawayTicket.collection.indexes();
        const legacyOrderIdx = indexes.find(
          (idx) =>
            idx.name === 'campaign_1_order_1' &&
            idx.unique &&
            !idx.partialFilterExpression
        );
        if (legacyOrderIdx) {
          await GiveawayTicket.collection.dropIndex('campaign_1_order_1');
        }
        await GiveawayTicket.createIndexes();
      } catch (err) {
        indexMigrationPromise = null;
        throw err;
      }
    })();
  }
  return indexMigrationPromise;
}

function buildPhoneRegex(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  const core = digits.length > 10 ? digits.slice(-10) : digits;
  return new RegExp(core.split('').join('\\D*'), 'i');
}

function getStartOfTodayIST() {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffsetMs);
  const startIst = Date.UTC(
    nowIst.getUTCFullYear(),
    nowIst.getUTCMonth(),
    nowIst.getUTCDate(),
    0,
    0,
    0,
    0
  );
  return new Date(startIst - istOffsetMs);
}

function generatePosReference() {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffsetMs);
  const yy = String(nowIst.getUTCFullYear()).slice(-2);
  const mm = String(nowIst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowIst.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `POS-${yy}${mm}${dd}-${rand}`;
}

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
 * Update milestone reached/pending state based on active ticket count.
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
    } else if (milestone.status === 'reached' && activeCount < milestone.targetCount) {
      milestone.status = 'pending';
      milestone.reachedAt = null;
      changed = true;
    }
  }

  if (changed) {
    await campaign.save();
  }

  return activeCount;
}

/**
 * Issue 1 giveaway ticket when an online order is delivered and meets minOrderAmount (incl. tax).
 */
async function issueTicketForDeliveredOrder(order) {
  await ensureGiveawayTicketIndexes();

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
    source: 'online',
    user: order.user || null,
    customerName: order.shippingAddress?.fullName || '',
    customerEmail: order.guestEmail || order.customerEmail || '',
    customerPhone: order.shippingAddress?.phone || '',
    order: order._id,
    orderNumber: order.orderNumber,
    billNumber: null,
    orderTotal,
    status: 'active',
    issuedAt: new Date(),
  });

  await syncCampaignMilestones(campaign);
  return ticket;
}

/**
 * Look up an existing customer by phone number across tickets, orders, and user accounts
 * so physical store counter staff get instant name auto-fill.
 */
async function lookupCustomerByPhone(phone) {
  const phoneRegex = buildPhoneRegex(phone);
  if (!phoneRegex) {
    return { found: false, customerName: '', customerEmail: '', customerPhone: String(phone || '').trim(), existingTicketsCount: 0 };
  }

  const [recentTicket, recentOrder, userDoc, existingTicketsCount] = await Promise.all([
    GiveawayTicket.findOne({ customerPhone: phoneRegex })
      .sort({ createdAt: -1 })
      .select('customerName customerEmail customerPhone'),
    Order.findOne({ 'shippingAddress.phone': phoneRegex })
      .sort({ createdAt: -1 })
      .select('shippingAddress.fullName shippingAddress.phone customerEmail'),
    User.findOne({ phone: phoneRegex }).select('name email phone'),
    GiveawayTicket.countDocuments({ customerPhone: phoneRegex, status: 'active' }),
  ]);

  const customerName =
    recentTicket?.customerName ||
    recentOrder?.shippingAddress?.fullName ||
    userDoc?.name ||
    '';
  const customerEmail =
    recentTicket?.customerEmail ||
    recentOrder?.customerEmail ||
    userDoc?.email ||
    '';
  const customerPhone =
    recentTicket?.customerPhone ||
    recentOrder?.shippingAddress?.phone ||
    userDoc?.phone ||
    String(phone || '').trim();

  return {
    found: Boolean(customerName || customerEmail || existingTicketsCount > 0),
    customerName,
    customerEmail,
    customerPhone,
    existingTicketsCount,
  };
}

/**
 * Issue 1 giveaway ticket for a physical shop (in-store) purchase.
 */
async function issueInStoreTicket({
  campaignId,
  customerName,
  customerPhone,
  customerEmail = '',
  billNumber = '',
  billAmount,
  notes = '',
  issuedBy = null,
}) {
  await ensureGiveawayTicketIndexes();

  const campaign = campaignId
    ? await GiveawayCampaign.findById(campaignId)
    : await getActiveCampaign(new Date());

  if (!campaign) {
    throw new AppError('No active giveaway campaign found', 404);
  }
  if (!campaign.isActive) {
    throw new AppError('This giveaway campaign is currently inactive', 400);
  }

  const total = Number(billAmount);
  const minAmount = Number(campaign.minOrderAmount || 0);
  if (!Number.isFinite(total) || total < minAmount) {
    throw new AppError(
      `Bill amount must be at least ₹${minAmount} to earn a giveaway coupon`,
      400
    );
  }

  const cleanPhone = String(customerPhone || '').trim();
  if (cleanPhone.replace(/\D/g, '').length < 6) {
    throw new AppError('Valid customer phone number is required', 400);
  }

  const cleanBill = String(billNumber || '').trim().toUpperCase();
  if (cleanBill) {
    const duplicate = await GiveawayTicket.findOne({
      campaign: campaign._id,
      billNumber: cleanBill,
    }).select('ticketCode status');
    if (duplicate) {
      throw new AppError(
        `Bill "${cleanBill}" already has coupon ${duplicate.ticketCode} (${duplicate.status})`,
        409
      );
    }
  }

  const phoneRegex = buildPhoneRegex(cleanPhone);
  const cleanEmail = String(customerEmail || '').trim().toLowerCase();
  let linkedUser = null;
  if (phoneRegex || cleanEmail) {
    const userOr = [];
    if (phoneRegex) userOr.push({ phone: phoneRegex });
    if (cleanEmail) userOr.push({ email: cleanEmail });
    linkedUser = await User.findOne({ $or: userOr }).select('_id');
  }

  const ticket = await GiveawayTicket.create({
    campaign: campaign._id,
    source: 'in_store',
    user: linkedUser?._id || null,
    customerName: String(customerName || '').trim() || 'Walk-in Customer',
    customerEmail: cleanEmail,
    customerPhone: cleanPhone,
    order: null,
    orderNumber: cleanBill || generatePosReference(),
    billNumber: cleanBill || null,
    orderTotal: total,
    notes: String(notes || '').trim(),
    issuedBy,
    status: 'active',
    issuedAt: new Date(),
  });

  const activeTicketsCount = await syncCampaignMilestones(campaign);
  return { ticket, campaign, activeTicketsCount };
}

/**
 * Get today's in-store counter stats & recent tickets for quick staff reference.
 */
async function getCounterSummary(campaignId) {
  const campaign = campaignId
    ? await GiveawayCampaign.findById(campaignId)
    : await getActiveCampaign(new Date());

  if (!campaign) {
    return {
      campaign: null,
      activeTicketsCount: 0,
      todayInStoreCount: 0,
      todayInStoreRevenue: 0,
      recentInStoreTickets: [],
    };
  }

  const startOfToday = getStartOfTodayIST();
  const [activeTicketsCount, todayAgg, recentInStoreTickets] = await Promise.all([
    GiveawayTicket.countDocuments({ campaign: campaign._id, status: 'active' }),
    GiveawayTicket.aggregate([
      {
        $match: {
          campaign: campaign._id,
          source: 'in_store',
          status: 'active',
          issuedAt: { $gte: startOfToday },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalAmount: { $sum: '$orderTotal' },
        },
      },
    ]),
    GiveawayTicket.find({
      campaign: campaign._id,
      source: 'in_store',
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('ticketCode customerName customerPhone orderNumber billNumber orderTotal status issuedAt voidReason'),
  ]);

  return {
    campaign,
    activeTicketsCount,
    todayInStoreCount: todayAgg[0]?.count || 0,
    todayInStoreRevenue: todayAgg[0]?.totalAmount || 0,
    recentInStoreTickets,
  };
}

/**
 * Void any active giveaway tickets linked to an order (e.g. on cancellation or return).
 */
async function voidTicketsForOrder(orderId, reason = 'Order cancelled or returned') {
  const tickets = await GiveawayTicket.find({ order: orderId, status: 'active' }).select('campaign');
  if (tickets.length === 0) return 0;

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

  const campaignIds = [...new Set(tickets.map((t) => String(t.campaign)))];
  for (const cid of campaignIds) {
    const campaign = await GiveawayCampaign.findById(cid);
    if (campaign) await syncCampaignMilestones(campaign);
  }

  return res.modifiedCount || 0;
}

/**
 * Void a single giveaway ticket by ID (e.g. in-store bill return or entry mistake).
 */
async function voidTicketById(ticketId, reason = 'Voided by admin') {
  const ticket = await GiveawayTicket.findById(ticketId);
  if (!ticket) {
    throw new AppError('Giveaway coupon not found', 404);
  }
  if (ticket.status === 'voided') {
    throw new AppError('This giveaway coupon is already voided', 400);
  }

  ticket.status = 'voided';
  ticket.voidedAt = new Date();
  ticket.voidReason = String(reason || '').trim() || 'Voided by admin';
  await ticket.save();

  const campaign = await GiveawayCampaign.findById(ticket.campaign);
  if (campaign) {
    await syncCampaignMilestones(campaign);
  }

  return ticket;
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
  ensureGiveawayTicketIndexes,
  buildPhoneRegex,
  getActiveCampaign,
  syncCampaignMilestones,
  issueTicketForDeliveredOrder,
  lookupCustomerByPhone,
  issueInStoreTicket,
  getCounterSummary,
  voidTicketsForOrder,
  voidTicketById,
  drawMilestoneWinner,
};
