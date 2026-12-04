function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Compute the effective unit price for a product or its selected variant.
 * Never trusts client-supplied prices.
 */
function getEffectivePrice(product, variant = null) {
  if (variant) {
    const base = Number(variant.price || 0);
    const sale = variant.salePrice;
    if (sale !== null && sale !== undefined && Number(sale) < base) {
      return round2(sale);
    }
    return round2(base);
  }

  const base = Number(product.basePrice || 0);
  const sale = product.salePrice;
  if (sale !== null && sale !== undefined && Number(sale) < base) {
    return round2(sale);
  }
  return round2(base);
}

function getPricingConfig() {
  const taxRate = process.env.TAX_RATE !== undefined ? Number(process.env.TAX_RATE) : 0.18;
  const freeShippingThreshold =
    process.env.FREE_SHIPPING_THRESHOLD !== undefined
      ? Number(process.env.FREE_SHIPPING_THRESHOLD)
      : 999;
  const shippingFlatRate =
    process.env.SHIPPING_FLAT_RATE !== undefined
      ? Number(process.env.SHIPPING_FLAT_RATE)
      : 99;

  return {
    taxRate: Number.isFinite(taxRate) ? taxRate : 0.18,
    freeShippingThreshold: Number.isFinite(freeShippingThreshold) ? freeShippingThreshold : 999,
    shippingFlatRate: Number.isFinite(shippingFlatRate) ? shippingFlatRate : 99,
  };
}

/**
 * Calculate subtotal, discount, shipping, tax, and total rounded to 2 decimal places.
 */
function calculateTotals({ subtotal, discount = 0 }) {
  const cleanSubtotal = Math.max(0, round2(subtotal));
  const cleanDiscount = Math.min(Math.max(0, round2(discount)), cleanSubtotal);
  const afterDiscount = Math.max(0, round2(cleanSubtotal - cleanDiscount));

  const { taxRate, freeShippingThreshold, shippingFlatRate } = getPricingConfig();

  const shipping =
    cleanSubtotal === 0
      ? 0
      : afterDiscount >= freeShippingThreshold
        ? 0
        : round2(shippingFlatRate);

  const tax = round2(afterDiscount * taxRate);
  const total = round2(afterDiscount + shipping + tax);

  return {
    subtotal: cleanSubtotal,
    discount: cleanDiscount,
    shipping,
    tax,
    total,
  };
}

module.exports = {
  round2,
  getEffectivePrice,
  getPricingConfig,
  calculateTotals,
};
