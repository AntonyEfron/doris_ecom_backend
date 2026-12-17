const multer = require('multer');
const AppError = require('../utils/AppError');

const storage = multer.memoryStorage();

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i;

function imageFileFilter(req, file, cb) {
  const mime = String(file.mimetype || '').toLowerCase();
  if (mime.startsWith('image/')) {
    return cb(null, true);
  }
  // iOS Files / Android file pickers sometimes report empty or octet-stream MIME for valid photos
  if ((!mime || mime === 'application/octet-stream') && IMAGE_EXT_RE.test(file.originalname || '')) {
    return cb(null, true);
  }
  return cb(
    new AppError('Unsupported file type. Please upload a JPG, PNG, WebP, or HEIC image.', 400),
    false
  );
}

const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per image (supports high-res mobile photos)
    files: 12,
  },
});

module.exports = upload;
