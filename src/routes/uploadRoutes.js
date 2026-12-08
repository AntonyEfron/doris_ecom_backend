const express = require('express');
const upload = require('../middleware/upload');
const uploadController = require('../controllers/uploadController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

router.use(protect, restrictTo('admin', 'vendor'));

router.post('/image', upload.single('image'), uploadController.uploadSingleImage);
router.post('/images', upload.array('images', 8), uploadController.uploadMultipleImages);
router.delete('/', uploadController.deleteImage);

module.exports = router;
