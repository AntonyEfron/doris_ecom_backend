const crypto = require('crypto');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { sendTokenResponse, clearTokenCookie } = require('../utils/token');

exports.register = catchAsync(async (req, res, next) => {
  const { name, email, password, phone } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    return next(new AppError('An account with this email already exists', 409));
  }

  const user = await User.create({
    name,
    email,
    password,
    phone,
    role: 'customer',
  });

  return sendTokenResponse(user, 201, res);
});

exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Invalid email or password', 401));
  }

  if (!user.isActive) {
    return next(new AppError('Your account has been deactivated. Contact support.', 401));
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  return sendTokenResponse(user, 200, res);
});

exports.logout = catchAsync(async (req, res) => {
  clearTokenCookie(res);
  return res.status(200).json({
    success: true,
    data: { message: 'Logged out successfully' },
  });
});

exports.getMe = catchAsync(async (req, res) => {
  return res.status(200).json({
    success: true,
    data: { user: req.user },
  });
});

exports.updateMe = catchAsync(async (req, res) => {
  const allowedFields = {};
  if (req.body.name !== undefined) allowedFields.name = req.body.name;
  if (req.body.phone !== undefined) allowedFields.phone = req.body.phone;
  if (req.body.avatar !== undefined) allowedFields.avatar = req.body.avatar;

  const user = await User.findByIdAndUpdate(req.user._id, allowedFields, {
    new: true,
    runValidators: true,
  });

  return res.status(200).json({
    success: true,
    data: { user },
  });
});

exports.changePassword = catchAsync(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+password');
  if (!user || !(await user.comparePassword(currentPassword))) {
    return next(new AppError('Current password is incorrect', 401));
  }

  user.password = newPassword;
  await user.save();

  return sendTokenResponse(user, 200, res);
});

exports.forgotPassword = catchAsync(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, isActive: true });

  if (user) {
    const rawToken = user.createPasswordResetToken();
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/reset-password/${rawToken}`;
    const clientBase = process.env.CLIENT_URL || 'http://localhost:3000';
    console.info(`[PASSWORD RESET] User: ${user.email}`);
    console.info(`[PASSWORD RESET] API Link: ${resetUrl}`);
    console.info(`[PASSWORD RESET] Client Link: ${clientBase}/reset-password/${rawToken}`);
  }

  return res.status(200).json({
    success: true,
    data: {
      message: 'If an account with that email exists, a password reset link has been generated.',
    },
  });
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
    isActive: true,
  }).select('+passwordResetToken +passwordResetExpires');

  if (!user) {
    return next(new AppError('Password reset token is invalid or has expired', 400));
  }

  user.password = req.body.password;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  return sendTokenResponse(user, 200, res);
});
