const Coupon = require('../models/Coupon');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');
const { hydrateCart, getOrCreateCart } = require('../services/cartService');

exports.validateCoupon = catchAsync(async (req, res, next) => {
  const code = String(req.body.code).trim().toUpperCase();
  const coupon = await Coupon.findOne({ code });
  if (!coupon) {
    return next(new AppError('Coupon code not found', 404));
  }

  const cart = await getOrCreateCart(req.user._id);
  const hydrated = await hydrateCart(cart, req.user);

  const { discount, eligibleSubtotal } = await coupon.validateForCart(
    { items: hydrated.items, subtotal: hydrated.pricing.subtotal },
    req.user
  );

  return res.status(200).json({
    success: true,
    data: {
      valid: true,
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      eligibleSubtotal,
      discount,
    },
  });
});

exports.getAllCoupons = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Coupon, req.query, {
    searchFields: ['code', 'description'],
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

exports.getCoupon = catchAsync(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new AppError('Coupon not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { coupon },
  });
});

exports.createCoupon = catchAsync(async (req, res) => {
  const coupon = await Coupon.create(req.body);
  return res.status(201).json({
    success: true,
    data: { coupon },
  });
});

exports.updateCoupon = catchAsync(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new AppError('Coupon not found', 404));
  }

  const editableFields = [
    'code',
    'description',
    'discountType',
    'discountValue',
    'maxDiscountAmount',
    'minOrderAmount',
    'startsAt',
    'expiresAt',
    'usageLimit',
    'perUserLimit',
    'applicableCategories',
    'applicableProducts',
    'isActive',
  ];

  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      coupon[field] = req.body[field];
    }
  }

  await coupon.save();

  return res.status(200).json({
    success: true,
    data: { coupon },
  });
});

exports.deleteCoupon = catchAsync(async (req, res, next) => {
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  if (!coupon) {
    return next(new AppError('Coupon not found', 404));
  }

  return res.status(204).send();
});
