const Order = require('../models/Order');
const GiveawayTicket = require('../models/GiveawayTicket');
const { buildPhoneRegex } = require('../services/giveawayService');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');
const {
  createOrderFromCart,
  createGuestOrder,
  previewGuestOrder,
  transitionOrderStatus,
} = require('../services/orderService');

exports.createGuestOrder = catchAsync(async (req, res) => {
  const order = await createGuestOrder({
    items: req.body.items,
    shippingAddress: {
      ...req.body.shippingAddress,
      country: req.body.shippingAddress?.country || 'India',
    },
    email: req.body.email,
    paymentMethod: req.body.paymentMethod,
    couponCode: req.body.couponCode,
    note: req.body.note,
  });

  return res.status(201).json({
    success: true,
    data: { order },
  });
});

exports.previewGuestOrder = catchAsync(async (req, res) => {
  const result = await previewGuestOrder({
    items: req.body.items || [],
    couponCode: req.body.couponCode,
  });

  return res.status(200).json({
    success: true,
    data: result,
  });
});

exports.trackOrders = catchAsync(async (req, res, next) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return next(new AppError('Please enter an Order Number, Phone Number, or Coupon Code', 400));
  }

  const normalizedUpper = q.toUpperCase();
  const digitsOnly = q.replace(/\D/g, '');
  const phoneRegex = buildPhoneRegex(q);
  const orFilters = [{ orderNumber: normalizedUpper }];
  const ticketFilters = [
    { ticketCode: normalizedUpper },
    { orderNumber: normalizedUpper },
    { billNumber: normalizedUpper },
  ];

  if (phoneRegex) {
    orFilters.push({ 'shippingAddress.phone': phoneRegex });
    ticketFilters.push({ customerPhone: phoneRegex });
  } else if (digitsOnly.length === 0) {
    orFilters.push({ 'shippingAddress.phone': q });
  }

  const [orders, directTickets] = await Promise.all([
    Order.find({ $or: orFilters })
      .sort({ createdAt: -1 })
      .limit(20)
      .select(
        'orderNumber items pricing coupon payment status statusHistory tracking shippingAddress.fullName shippingAddress.city shippingAddress.state deliveredAt cancelledAt createdAt'
      ),
    GiveawayTicket.find({ $or: ticketFilters })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('campaign', 'title')
      .select(
        'source order orderNumber billNumber orderTotal customerName ticketCode status issuedAt voidReason campaign'
      ),
  ]);

  const orderIds = orders.map((o) => o._id);
  const orderTickets = orderIds.length
    ? await GiveawayTicket.find({ order: { $in: orderIds } })
        .populate('campaign', 'title')
        .select('order ticketCode status issuedAt voidReason campaign')
    : [];

  const ticketByOrder = new Map(orderTickets.map((t) => [t.order.toString(), t]));
  const orderIdSet = new Set(orderIds.map((id) => id.toString()));

  const results = orders.map((o) => ({
    ...o.toJSON(),
    giveawayTicket: ticketByOrder.get(o._id.toString()) || null,
  }));

  const giveawayTickets = directTickets
    .filter((t) => t.source === 'in_store' || !t.order || !orderIdSet.has(t.order.toString()))
    .map((t) => t.toJSON());

  return res.status(200).json({
    success: true,
    data: { orders: results, giveawayTickets },
  });
});

exports.createOrder = catchAsync(async (req, res) => {
  const order = await createOrderFromCart({
    user: req.user,
    shippingAddressId: req.body.shippingAddressId,
    billingAddressId: req.body.billingAddressId,
    paymentMethod: req.body.paymentMethod,
    couponCode: req.body.couponCode,
    note: req.body.note,
  });

  return res.status(201).json({
    success: true,
    data: { order },
  });
});

exports.getMyOrders = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Order, req.query, {
    baseFilter: { user: req.user._id },
    searchFields: ['orderNumber'],
    defaultSort: '-createdAt',
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getAllOrders = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Order, req.query, {
    searchFields: ['orderNumber', 'shippingAddress.fullName'],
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

exports.getOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id).populate('user', 'name email phone');
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  const orderOwnerId = order.user
    ? order.user._id
      ? order.user._id.toString()
      : order.user.toString()
    : null;
  if (req.user.role !== 'admin' && orderOwnerId !== req.user._id.toString()) {
    return next(new AppError('You do not have permission to view this order', 403));
  }

  return res.status(200).json({
    success: true,
    data: { order },
  });
});

exports.cancelOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  if (
    req.user.role !== 'admin' &&
    (!order.user || order.user.toString() !== req.user._id.toString())
  ) {
    return next(new AppError('You do not have permission to cancel this order', 403));
  }

  const updated = await transitionOrderStatus({
    order,
    newStatus: 'cancelled',
    note: req.body.reason || 'Order cancelled by user',
    changedBy: req.user._id,
    cancelReason: req.body.reason,
  });

  return res.status(200).json({
    success: true,
    data: { order: updated },
  });
});

exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  const updated = await transitionOrderStatus({
    order,
    newStatus: req.body.status,
    note: req.body.note,
    changedBy: req.user._id,
  });

  return res.status(200).json({
    success: true,
    data: { order: updated },
  });
});

exports.updateOrderPayment = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  order.payment.status = req.body.status;
  if (req.body.transactionId !== undefined) {
    order.payment.transactionId = req.body.transactionId;
  }
  if (req.body.status === 'paid' && !order.payment.paidAt) {
    order.payment.paidAt = new Date();
  }

  await order.save();

  return res.status(200).json({
    success: true,
    data: { order },
  });
});

exports.updateOrderTracking = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return next(new AppError('Order not found', 404));
  }

  order.tracking = {
    carrier: req.body.carrier,
    trackingNumber: req.body.trackingNumber,
    url: req.body.url || '',
  };

  await order.save();

  return res.status(200).json({
    success: true,
    data: { order },
  });
});

exports.getOrderStats = catchAsync(async (req, res) => {
  const period = req.query.period === 'month' ? 'month' : 'day';
  const dateFormat = period === 'month' ? '%Y-%m' : '%Y-%m-%d';

  const [summaryAgg, statusAgg, revenueByPeriod, topProducts] = await Promise.all([
    Order.aggregate([
      { $match: { status: { $nin: ['cancelled', 'returned'] } } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$pricing.total' },
          activeOrderCount: { $sum: 1 },
          averageOrderValue: { $avg: '$pricing.total' },
        },
      },
    ]),
    Order.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          revenue: { $sum: '$pricing.total' },
        },
      },
      { $project: { _id: 0, status: '$_id', count: 1, revenue: { $round: ['$revenue', 2] } } },
      { $sort: { count: -1 } },
    ]),
    Order.aggregate([
      { $match: { status: { $nin: ['cancelled', 'returned'] } } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
          orders: { $sum: 1 },
          revenue: { $sum: '$pricing.total' },
        },
      },
      { $project: { _id: 0, period: '$_id', orders: 1, revenue: { $round: ['$revenue', 2] } } },
      { $sort: { period: 1 } },
    ]),
    Order.aggregate([
      { $match: { status: { $nin: ['cancelled', 'returned'] } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.product',
          name: { $first: '$items.name' },
          unitsSold: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.lineTotal' },
        },
      },
      { $sort: { unitsSold: -1, revenue: -1 } },
      { $limit: 10 },
      {
        $project: {
          _id: 0,
          productId: '$_id',
          name: 1,
          unitsSold: 1,
          revenue: { $round: ['$revenue', 2] },
        },
      },
    ]),
  ]);

  const totalOrders = statusAgg.reduce((sum, s) => sum + s.count, 0);
  const summary = summaryAgg[0]
    ? {
        totalOrders,
        activeOrders: summaryAgg[0].activeOrderCount,
        totalRevenue: Math.round(summaryAgg[0].totalRevenue * 100) / 100,
        averageOrderValue: Math.round(summaryAgg[0].averageOrderValue * 100) / 100,
      }
    : {
        totalOrders,
        activeOrders: 0,
        totalRevenue: 0,
        averageOrderValue: 0,
      };

  return res.status(200).json({
    success: true,
    data: {
      summary,
      ordersByStatus: statusAgg,
      revenueByPeriod,
      topProducts,
    },
  });
});
