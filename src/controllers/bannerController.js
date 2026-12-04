const Banner = require('../models/Banner');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

exports.getAllBanners = catchAsync(async (req, res) => {
  const extraFilter = {};
  if (req.query.activeOnly === 'true') {
    const now = new Date();
    extraFilter.isActive = true;
    extraFilter.$and = [
      { $or: [{ startsAt: { $exists: false } }, { startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: { $exists: false } }, { endsAt: null }, { endsAt: { $gte: now } }] },
    ];
  }

  const features = new ApiFeatures(Banner, req.query, {
    reservedFields: ['activeOnly'],
    searchFields: ['title'],
    defaultSort: '-createdAt',
  })
    .filter(extraFilter)
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.createBanner = catchAsync(async (req, res) => {
  const banner = await Banner.create(req.body);
  return res.status(201).json({
    success: true,
    data: { banner },
  });
});

exports.updateBanner = catchAsync(async (req, res, next) => {
  const banner = await Banner.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!banner) {
    return next(new AppError('Banner not found', 404));
  }
  return res.status(200).json({
    success: true,
    data: { banner },
  });
});

exports.deleteBanner = catchAsync(async (req, res, next) => {
  const banner = await Banner.findByIdAndDelete(req.params.id);
  if (!banner) {
    return next(new AppError('Banner not found', 404));
  }
  return res.status(204).send();
});
