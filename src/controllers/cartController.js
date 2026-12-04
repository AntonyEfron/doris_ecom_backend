const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Coupon = require('../models/Coupon');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { getEffectivePrice } = require('../services/pricingService');
const { hydrateCart, getOrCreateCart } = require('../services/cartService');

exports.getCart = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  const data = await hydrateCart(cart, req.user);

  return res.status(200).json({
    success: true,
    data,
  });
});

exports.addItemToCart = catchAsync(async (req, res, next) => {
  const { productId, variantId = null } = req.body;
  const quantity = Number(req.body.quantity || 1);

  const product = await Product.findById(productId);
  if (!product || !product.isActive || product.status !== 'active') {
    return next(new AppError('Product not found or unavailable', 404));
  }

  let variant = null;
  if (product.hasVariants) {
    if (!variantId) {
      return next(new AppError('Please select a variant for this product', 400));
    }
    variant = await Variant.findOne({
      _id: variantId,
      product: product._id,
      isActive: true,
    });
    if (!variant) {
      return next(new AppError('Selected variant not found or unavailable', 404));
    }
  } else if (variantId) {
    return next(new AppError('This product does not have variants', 400));
  }

  const availableStock = variant ? variant.stock : product.stock;
  if (availableStock <= 0) {
    return next(new AppError('This item is currently out of stock', 400));
  }

  const cart = await getOrCreateCart(req.user._id);
  const existingItem = cart.items.find(
    (item) =>
      item.product.toString() === product._id.toString() &&
      String(item.variant || '') === String(variant ? variant._id : '')
  );

  const newQty = (existingItem ? existingItem.quantity : 0) + quantity;
  if (newQty > availableStock) {
    return next(
      new AppError(
        `Cannot add ${quantity} item(s). Only ${availableStock} unit(s) available in stock`,
        400
      )
    );
  }

  const livePrice = getEffectivePrice(product, variant);

  if (existingItem) {
    existingItem.quantity = newQty;
    existingItem.priceSnapshot = livePrice;
  } else {
    cart.items.push({
      product: product._id,
      variant: variant ? variant._id : null,
      quantity: newQty,
      priceSnapshot: livePrice,
    });
  }

  await cart.save();
  const data = await hydrateCart(cart, req.user);

  return res.status(200).json({
    success: true,
    data,
  });
});

exports.updateCartItem = catchAsync(async (req, res, next) => {
  const quantity = Number(req.body.quantity);
  const cart = await getOrCreateCart(req.user._id);

  const item = cart.items.id(req.params.itemId);
  if (!item) {
    return next(new AppError('Cart item not found', 404));
  }

  const product = await Product.findById(item.product);
  if (!product || !product.isActive || product.status !== 'active') {
    return next(new AppError('Product is no longer available', 400));
  }

  let variant = null;
  if (item.variant) {
    variant = await Variant.findOne({ _id: item.variant, isActive: true });
    if (!variant) {
      return next(new AppError('Product variant is no longer available', 400));
    }
  }

  const availableStock = variant ? variant.stock : product.stock;
  if (quantity > availableStock) {
    return next(
      new AppError(`Requested quantity (${quantity}) exceeds available stock (${availableStock})`, 400)
    );
  }

  item.quantity = quantity;
  item.priceSnapshot = getEffectivePrice(product, variant);
  await cart.save();

  const data = await hydrateCart(cart, req.user);
  return res.status(200).json({
    success: true,
    data,
  });
});

exports.removeCartItem = catchAsync(async (req, res, next) => {
  const cart = await getOrCreateCart(req.user._id);
  const item = cart.items.id(req.params.itemId);
  if (!item) {
    return next(new AppError('Cart item not found', 404));
  }

  item.deleteOne();
  if (cart.items.length === 0) {
    cart.coupon = null;
  }
  await cart.save();

  const data = await hydrateCart(cart, req.user);
  return res.status(200).json({
    success: true,
    data,
  });
});

exports.clearCart = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  cart.items = [];
  cart.coupon = null;
  await cart.save();

  const data = await hydrateCart(cart, req.user);
  return res.status(200).json({
    success: true,
    data,
  });
});

exports.applyCouponToCart = catchAsync(async (req, res, next) => {
  const code = String(req.body.code).trim().toUpperCase();
  const coupon = await Coupon.findOne({ code });
  if (!coupon) {
    return next(new AppError('Coupon code not found', 404));
  }

  const cart = await getOrCreateCart(req.user._id);
  if (cart.items.length === 0) {
    return next(new AppError('Cannot apply coupon to an empty cart', 400));
  }

  // Hydrate without coupon first to get current items and subtotal
  cart.coupon = null;
  const currentCart = await hydrateCart(cart, req.user);

  await coupon.validateForCart(
    { items: currentCart.items, subtotal: currentCart.pricing.subtotal },
    req.user
  );

  cart.coupon = coupon._id;
  await cart.save();

  const data = await hydrateCart(cart, req.user);
  return res.status(200).json({
    success: true,
    data,
  });
});

exports.removeCouponFromCart = catchAsync(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  cart.coupon = null;
  await cart.save();

  const data = await hydrateCart(cart, req.user);
  return res.status(200).json({
    success: true,
    data,
  });
});
