const GiveawayCampaign = require('../models/GiveawayCampaign');
const GiveawayTicket = require('../models/GiveawayTicket');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');
const {
  getActiveCampaign,
  syncCampaignMilestones,
  drawMilestoneWinner,
} = require('../services/giveawayService');

function maskName(name) {
  if (!name) return 'Winner';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

exports.getActiveGiveaway = catchAsync(async (req, res) => {
  const campaign = await getActiveCampaign(new Date());
  if (!campaign) {
    return res.status(200).json({
      success: true,
      data: {
        campaign: null,
        activeTicketsCount: 0,
        nextMilestone: null,
      },
    });
  }

  await campaign.populate([
    { path: 'milestones.winnerUser', select: 'name' },
    { path: 'milestones.winnerTicket', select: 'ticketCode customerName' },
  ]);

  const activeTicketsCount = await GiveawayTicket.countDocuments({
    campaign: campaign._id,
    status: 'active',
  });

  const milestones = campaign.milestones.map((m) => ({
    _id: m._id,
    targetCount: m.targetCount,
    title: m.title,
    prizeName: m.prizeName,
    status: m.status,
    reachedAt: m.reachedAt,
    drawnAt: m.drawnAt,
    winnerTicketCode: m.winnerTicket?.ticketCode || null,
    winnerName: m.winnerUser
      ? maskName(m.winnerUser.name)
      : m.winnerTicket?.customerName
        ? maskName(m.winnerTicket.customerName)
        : null,
  }));

  const nextMilestone =
    milestones.find((m) => m.status === 'pending') ||
    milestones.find((m) => m.status === 'reached') ||
    milestones[milestones.length - 1] ||
    null;

  return res.status(200).json({
    success: true,
    data: {
      campaign: {
        _id: campaign._id,
        title: campaign.title,
        description: campaign.description,
        minOrderAmount: campaign.minOrderAmount,
        startsAt: campaign.startsAt,
        endsAt: campaign.endsAt,
        milestones,
      },
      activeTicketsCount,
      nextMilestone,
    },
  });
});

exports.getMyGiveawayTickets = catchAsync(async (req, res) => {
  const tickets = await GiveawayTicket.find({ user: req.user._id })
    .populate('campaign', 'title minOrderAmount isActive milestones')
    .sort({ createdAt: -1 });

  const enriched = tickets.map((t) => {
    const obj = t.toJSON();
    const wonMilestone = obj.campaign?.milestones?.find(
      (m) => m.winnerTicket && m.winnerTicket.toString() === obj._id.toString()
    );
    return {
      ...obj,
      campaignTitle: obj.campaign?.title || 'Giveaway',
      wonPrize: wonMilestone ? wonMilestone.prizeName : null,
    };
  });

  return res.status(200).json({
    success: true,
    data: { tickets: enriched },
  });
});

exports.getAllGiveaways = catchAsync(async (req, res) => {
  const campaigns = await GiveawayCampaign.find()
    .populate('milestones.winnerUser', 'name email phone')
    .populate('milestones.winnerTicket', 'ticketCode orderNumber')
    .sort({ createdAt: -1 });

  const countsAgg = await GiveawayTicket.aggregate([
    {
      $group: {
        _id: { campaign: '$campaign', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  const countMap = {};
  for (const row of countsAgg) {
    const cid = row._id.campaign.toString();
    if (!countMap[cid]) countMap[cid] = { active: 0, voided: 0 };
    countMap[cid][row._id.status] = row.count;
  }

  const enriched = campaigns.map((c) => {
    const obj = c.toJSON();
    const counts = countMap[c._id.toString()] || { active: 0, voided: 0 };
    return {
      ...obj,
      activeTicketsCount: counts.active || 0,
      voidedTicketsCount: counts.voided || 0,
    };
  });

  return res.status(200).json({
    success: true,
    data: { campaigns: enriched },
  });
});

exports.createGiveaway = catchAsync(async (req, res) => {
  const { title, description, minOrderAmount, milestones, startsAt, endsAt, isActive } = req.body;

  const campaign = await GiveawayCampaign.create({
    title,
    description: description || '',
    minOrderAmount: Number(minOrderAmount),
    milestones: milestones.map((m) => ({
      targetCount: Number(m.targetCount),
      title: m.title || '',
      prizeName: m.prizeName,
    })),
    startsAt: startsAt || null,
    endsAt: endsAt || null,
    isActive: isActive !== undefined ? Boolean(isActive) : true,
  });

  return res.status(201).json({
    success: true,
    data: { campaign },
  });
});

exports.updateGiveaway = catchAsync(async (req, res, next) => {
  const campaign = await GiveawayCampaign.findById(req.params.id);
  if (!campaign) {
    return next(new AppError('Giveaway campaign not found', 404));
  }

  for (const field of ['title', 'description', 'startsAt', 'endsAt', 'isActive']) {
    if (req.body[field] !== undefined) {
      campaign[field] = req.body[field];
    }
  }
  if (req.body.minOrderAmount !== undefined) {
    campaign.minOrderAmount = Number(req.body.minOrderAmount);
  }

  if (Array.isArray(req.body.milestones)) {
    const existingById = new Map(
      campaign.milestones.map((m) => [m._id.toString(), m])
    );
    campaign.milestones = req.body.milestones.map((incoming) => {
      const prev = incoming._id ? existingById.get(String(incoming._id)) : null;
      if (prev) {
        prev.targetCount = Number(incoming.targetCount ?? prev.targetCount);
        prev.title = incoming.title !== undefined ? incoming.title : prev.title;
        prev.prizeName = incoming.prizeName !== undefined ? incoming.prizeName : prev.prizeName;
        return prev;
      }
      return {
        targetCount: Number(incoming.targetCount),
        title: incoming.title || '',
        prizeName: incoming.prizeName,
      };
    });
  }

  await campaign.save();
  const activeTicketsCount = await syncCampaignMilestones(campaign);

  await campaign.populate([
    { path: 'milestones.winnerUser', select: 'name email phone' },
    { path: 'milestones.winnerTicket', select: 'ticketCode orderNumber' },
  ]);

  return res.status(200).json({
    success: true,
    data: {
      campaign: {
        ...campaign.toJSON(),
        activeTicketsCount,
      },
    },
  });
});

exports.getCampaignTickets = catchAsync(async (req, res, next) => {
  const campaign = await GiveawayCampaign.findById(req.params.id);
  if (!campaign) {
    return next(new AppError('Giveaway campaign not found', 404));
  }

  const features = new ApiFeatures(GiveawayTicket, req.query, {
    baseFilter: { campaign: campaign._id },
    searchFields: ['ticketCode', 'orderNumber'],
    defaultSort: '-createdAt',
    populate: { path: 'user', select: 'name email phone' },
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.drawMilestone = catchAsync(async (req, res) => {
  const { campaign, milestone, winnerTicket } = await drawMilestoneWinner({
    campaignId: req.params.id,
    milestoneId: req.params.milestoneId,
  });

  await campaign.populate([
    { path: 'milestones.winnerUser', select: 'name email phone' },
    { path: 'milestones.winnerTicket', select: 'ticketCode orderNumber' },
  ]);

  return res.status(200).json({
    success: true,
    data: {
      campaign,
      milestone,
      winnerTicket,
    },
  });
});
