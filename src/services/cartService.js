const Cart = require('../models/Cart');
const { round2, getEffectivePrice, calculateTotals } = require('./pricingService');

/**
 * Hydrate a cart document with live product/variant details, detect price changes
 * and stock issues, evaluate any attached coupon, and calculate totals.
 */
async function hydrateCart(cartDoc, user) {
  if (!cartDoc) {
    return {
      items: [],
      coupon: null,
      couponError: null,
      pricing: calculateTotals({ subtotal: 0, discount: 0 }),
      hasOutOfStock: false,
      hasPriceChanges: false,
    };
  }

  await cartDoc.populate([
    {
      path: 'items.product',
      select:
        'name slug images basePrice salePrice currency stock hasVariants status isActive category subCategory sku',
    },
    {
      path: 'items.variant',
      select: 'sku optionValues price salePrice stock images isActive',
    },
    {
      path: 'coupon',
    },
  ]);

  let subtotal = 0;
  let hasOutOfStock = false;
  let hasPriceChanges = false;

  const hydratedItems = cartDoc.items.map((item) => {
    const product = item.product && typeof item.product === 'object' ? item.product : null;
    const variant = item.variant && typeof item.variant === 'object' ? item.variant : null;

    const productAvailable =
      Boolean(product) && product.isActive === true && product.status === 'active';
    const variantRequired = Boolean(item.variant);
    const variantAvailable = !variantRequired || (Boolean(variant) && variant.isActive === true);
    const isAvailable = productAvailable && variantAvailable;

    const availableStock = !isAvailable
      ? 0
      : variant
        ? variant.stock || 0
        : product.stock || 0;

    const currentPrice = isAvailable
      ? getEffectivePrice(product, variant)
      : round2(item.priceSnapshot);

    const outOfStock = !isAvailable || availableStock <= 0 || item.quantity > availableStock;
    const priceChanged =
      isAvailable && round2(item.priceSnapshot) !== round2(currentPrice);

    if (outOfStock) hasOutOfStock = true;
    if (priceChanged) hasPriceChanges = true;

    const lineTotal = round2(currentPrice * item.quantity);
    subtotal = round2(subtotal + lineTotal);

    return {
      _id: item._id,
      product,
      variant,
      quantity: item.quantity,
      priceSnapshot: round2(item.priceSnapshot),
      currentPrice,
      lineTotal,
      availableStock,
      outOfStock,
      priceChanged,
      isAvailable,
    };
  });

  let discount = 0;
  let appliedCoupon = null;
  let couponError = null;

  if (cartDoc.coupon && hydratedItems.length > 0) {
    try {
      const couponResult = await cartDoc.coupon.validateForCart(
        { items: hydratedItems, subtotal },
        user
      );
      discount = couponResult.discount;
      appliedCoupon = {
        _id: cartDoc.coupon._id,
        code: cartDoc.coupon.code,
        description: cartDoc.coupon.description,
        discountType: cartDoc.coupon.discountType,
        discountValue: cartDoc.coupon.discountValue,
        maxDiscountAmount: cartDoc.coupon.maxDiscountAmount,
      };
    } catch (err) {
      discount = 0;
      couponError = err.message;
    }
  }

  const pricing = calculateTotals({ subtotal, discount });

  return {
    _id: cartDoc._id,
    user: cartDoc.user,
    items: hydratedItems,
    coupon: appliedCoupon,
    couponError,
    pricing,
    hasOutOfStock,
    hasPriceChanges,
  };
}

async function getOrCreateCart(userId) {
  let cart = await Cart.findOne({ user: userId });
  if (!cart) {
    cart = await Cart.create({ user: userId, items: [] });
  }
  return cart;
}

module.exports = {
  hydrateCart,
  getOrCreateCart,
};
