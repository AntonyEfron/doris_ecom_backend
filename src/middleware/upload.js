const multer = require('multer');
const AppError = require('../utils/AppError');

const storage = multer.memoryStorage();

function imageFileFilter(req, file, cb) {
  if (file.mimetype && file.mimetype.startsWith('image/')) {
    return cb(null, true);
  }
  return cb(
    new AppError('Unsupported file type. Please upload an image file.', 400),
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
