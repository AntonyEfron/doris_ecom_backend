const multer = require('multer');
const AppError = require('../utils/AppError');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const storage = multer.memoryStorage();

function imageFileFilter(req, file, cb) {
  if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(null, true);
  }
  return cb(
    new AppError(
      'Unsupported file type. Only JPEG, PNG, WebP, AVIF, and GIF images are allowed.',
      400
    ),
    false
  );
}

const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 8,
  },
});

module.exports = upload;
