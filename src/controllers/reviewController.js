const Product = require('../models/Product');
const Order = require('../models/Order');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

exports.getProductReviews = catchAsync(async (req, res, next) => {
  const productExists = await Product.exists({ _id: req.params.productId });
  if (!productExists) {
    return next(new AppError('Product not found', 404));
  }

  const baseFilter = { product: req.params.productId };
  if (!req.user || req.user.role !== 'admin') {
    baseFilter.isApproved = true;
  }

  const features = new ApiFeatures(Review, req.query, {
    baseFilter,
    searchFields: ['title', 'comment'],
    defaultSort: '-createdAt',
    populate: { path: 'user', select: 'name avatar' },
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.createReview = catchAsync(async (req, res, next) => {
  const { productId } = req.params;
  const product = await Product.findById(productId);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  const existing = await Review.findOne({ product: productId, user: req.user._id });
  if (existing) {
    return next(new AppError('You have already reviewed this product', 409));
  }

  const deliveredOrder = await Order.findOne({
    user: req.user._id,
    status: 'delivered',
    'items.product': productId,
  }).select('_id');

  const review = await Review.create({
    product: productId,
    user: req.user._id,
    order: deliveredOrder ? deliveredOrder._id : null,
    rating: req.body.rating,
    title: req.body.title,
    comment: req.body.comment,
    images: req.body.images || [],
    isVerifiedPurchase: Boolean(deliveredOrder),
  });

  await review.populate('user', 'name avatar');

  return res.status(201).json({
    success: true,
    data: { review },
  });
});

exports.updateReview = catchAsync(async (req, res, next) => {
  const review = await Review.findById(req.params.id);
  if (!review) {
    return next(new AppError('Review not found', 404));
  }

  if (req.user.role !== 'admin' && review.user.toString() !== req.user._id.toString()) {
    return next(new AppError('You can only edit your own reviews', 403));
  }

  for (const field of ['rating', 'title', 'comment', 'images']) {
    if (req.body[field] !== undefined) {
      review[field] = req.body[field];
    }
  }

  await review.save();
  await review.populate('user', 'name avatar');

  return res.status(200).json({
    success: true,
    data: { review },
  });
});

exports.deleteReview = catchAsync(async (req, res, next) => {
  const review = await Review.findById(req.params.id);
  if (!review) {
    return next(new AppError('Review not found', 404));
  }

  if (req.user.role !== 'admin' && review.user.toString() !== req.user._id.toString()) {
    return next(new AppError('You can only delete your own reviews', 403));
  }

  await Review.findOneAndDelete({ _id: review._id });
  return res.status(204).send();
});

exports.approveReview = catchAsync(async (req, res, next) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { isApproved: req.body.isApproved },
    { new: true, runValidators: true }
  ).populate('user', 'name avatar');

  if (!review) {
    return next(new AppError('Review not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { review },
  });
});
