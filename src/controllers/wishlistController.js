const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');

exports.getWishlist = catchAsync(async (req, res) => {
  let wishlist = await Wishlist.findOne({ user: req.user._id }).populate({
    path: 'products',
    select: 'name slug images basePrice salePrice currency ratingsAverage ratingsCount stock hasVariants status isActive',
    populate: { path: 'variants', match: { isActive: true }, select: 'price salePrice stock' },
  });

  if (!wishlist) {
    wishlist = await Wishlist.create({ user: req.user._id, products: [] });
  }

  return res.status(200).json({
    success: true,
    data: { wishlist },
  });
});

exports.addToWishlist = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.productId);
  if (!product || !product.isActive || product.status === 'archived') {
    return next(new AppError('Product not found', 404));
  }

  const wishlist = await Wishlist.findOneAndUpdate(
    { user: req.user._id },
    { $addToSet: { products: product._id } },
    { new: true, upsert: true }
  ).populate({
    path: 'products',
    select: 'name slug images basePrice salePrice currency ratingsAverage ratingsCount stock hasVariants status isActive',
  });

  return res.status(200).json({
    success: true,
    data: { wishlist },
  });
});

exports.removeFromWishlist = catchAsync(async (req, res) => {
  const wishlist = await Wishlist.findOneAndUpdate(
    { user: req.user._id },
    { $pull: { products: req.params.productId } },
    { new: true, upsert: true }
  ).populate({
    path: 'products',
    select: 'name slug images basePrice salePrice currency ratingsAverage ratingsCount stock hasVariants status isActive',
  });

  return res.status(200).json({
    success: true,
    data: { wishlist },
  });
});
