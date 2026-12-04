const User = require('../models/User');
const Address = require('../models/Address');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

// Admin: User management
exports.getAllUsers = catchAsync(async (req, res) => {
  const features = new ApiFeatures(User, req.query, {
    searchFields: ['name', 'email', 'phone'],
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getUser = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    return next(new AppError('User not found', 404));
  }
  return res.status(200).json({
    success: true,
    data: { user },
  });
});

exports.updateUser = catchAsync(async (req, res, next) => {
  const updates = {};
  for (const field of ['name', 'role', 'isActive', 'isEmailVerified', 'phone']) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const user = await User.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });

  if (!user) {
    return next(new AppError('User not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { user },
  });
});

exports.deactivateUser = catchAsync(async (req, res, next) => {
  if (req.params.id === req.user._id.toString()) {
    return next(new AppError('You cannot deactivate your own admin account', 400));
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { isActive: false },
    { new: true }
  );

  if (!user) {
    return next(new AppError('User not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { user },
  });
});

// Customer: Address management
exports.getMyAddresses = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Address, req.query, {
    baseFilter: { user: req.user._id },
    searchFields: ['fullName', 'city', 'state', 'postalCode', 'line1'],
    defaultSort: '-isDefault -createdAt',
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getMyAddress = catchAsync(async (req, res, next) => {
  const address = await Address.findOne({ _id: req.params.id, user: req.user._id });
  if (!address) {
    return next(new AppError('Address not found', 404));
  }
  return res.status(200).json({
    success: true,
    data: { address },
  });
});

exports.createMyAddress = catchAsync(async (req, res) => {
  const count = await Address.countDocuments({ user: req.user._id });
  const isDefault = req.body.isDefault !== undefined ? Boolean(req.body.isDefault) : count === 0;

  const address = await Address.create({
    user: req.user._id,
    fullName: req.body.fullName,
    phone: req.body.phone,
    line1: req.body.line1,
    line2: req.body.line2,
    city: req.body.city,
    state: req.body.state,
    postalCode: req.body.postalCode,
    country: req.body.country || 'India',
    type: req.body.type || 'home',
    isDefault,
  });

  return res.status(201).json({
    success: true,
    data: { address },
  });
});

exports.updateMyAddress = catchAsync(async (req, res, next) => {
  const address = await Address.findOne({ _id: req.params.id, user: req.user._id });
  if (!address) {
    return next(new AppError('Address not found', 404));
  }

  const editableFields = [
    'fullName',
    'phone',
    'line1',
    'line2',
    'city',
    'state',
    'postalCode',
    'country',
    'type',
    'isDefault',
  ];

  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      address[field] = req.body[field];
    }
  }

  await address.save();

  return res.status(200).json({
    success: true,
    data: { address },
  });
});

exports.deleteMyAddress = catchAsync(async (req, res, next) => {
  const address = await Address.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!address) {
    return next(new AppError('Address not found', 404));
  }

  if (address.isDefault) {
    const nextAddress = await Address.findOne({ user: req.user._id }).sort('-createdAt');
    if (nextAddress) {
      nextAddress.isDefault = true;
      await nextAddress.save();
    }
  }

  return res.status(204).send();
});

exports.setDefaultAddress = catchAsync(async (req, res, next) => {
  const address = await Address.findOne({ _id: req.params.id, user: req.user._id });
  if (!address) {
    return next(new AppError('Address not found', 404));
  }

  address.isDefault = true;
  await address.save();

  return res.status(200).json({
    success: true,
    data: { address },
  });
});
