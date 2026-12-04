const express = require('express');
const reviewController = require('../controllers/reviewController');
const { protect, restrictTo } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  updateReviewRules,
  reviewIdParamRule,
  approveReviewRules,
} = require('../validators/reviewValidator');

const router = express.Router();

router.use(protect);

router.patch('/:id', updateReviewRules, validate, reviewController.updateReview);
router.delete('/:id', reviewIdParamRule, validate, reviewController.deleteReview);
router.patch('/:id/approve', restrictTo('admin'), approveReviewRules, validate, reviewController.approveReview);

module.exports = router;
