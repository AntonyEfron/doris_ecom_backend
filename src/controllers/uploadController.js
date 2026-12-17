const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require('../config/cloudinary');

const ALLOWED_FOLDERS = new Set([
  'doris/products',
  'doris/categories',
  'doris/brands',
  'doris/banners',
  'doris/uploads',
]);

function resolveFolder(rawFolder) {
  const folder = String(rawFolder || 'doris/uploads').trim();
  return ALLOWED_FOLDERS.has(folder) ? folder : 'doris/uploads';
}

exports.uploadSingleImage = catchAsync(async (req, res, next) => {
  if (!isCloudinaryConfigured()) {
    return next(
      new AppError(
        'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in .env.',
        503
      )
    );
  }

  if (!req.file) {
    return next(new AppError('Please attach an image file under the "image" field', 400));
  }
  if (!req.file.buffer || req.file.buffer.length === 0) {
    return next(new AppError('Uploaded image file is empty. Please re-select the photo.', 400));
  }

  const folder = resolveFolder(req.body.folder || req.query.folder);
  const uploaded = await uploadBufferToCloudinary(req.file.buffer, { folder });

  return res.status(201).json({
    success: true,
    data: uploaded,
  });
});

exports.uploadMultipleImages = catchAsync(async (req, res, next) => {
  if (!isCloudinaryConfigured()) {
    return next(
      new AppError(
        'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in .env.',
        503
      )
    );
  }

  if (!req.files || req.files.length === 0) {
    return next(new AppError('Please attach one or more image files under the "images" field', 400));
  }
  if (req.files.some((file) => !file.buffer || file.buffer.length === 0)) {
    return next(new AppError('One or more selected image files are empty. Please re-select them.', 400));
  }

  const folder = resolveFolder(req.body.folder || req.query.folder);
  const images = await Promise.all(
    req.files.map((file) => uploadBufferToCloudinary(file.buffer, { folder }))
  );

  return res.status(201).json({
    success: true,
    data: { images },
  });
});

exports.deleteImage = catchAsync(async (req, res, next) => {
  if (!isCloudinaryConfigured()) {
    return next(new AppError('Cloudinary is not configured.', 503));
  }

  const publicId = req.body.publicId || req.query.publicId;
  if (!publicId || typeof publicId !== 'string') {
    return next(new AppError('publicId is required to delete an image', 400));
  }

  const result = await deleteFromCloudinary(publicId.trim());
  return res.status(200).json({
    success: true,
    data: { publicId, result },
  });
});
