const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { round2 } = require('../services/pricingService');

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Coupon code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      minlength: [3, 'Coupon code must be at least 3 characters'],
      maxlength: [32, 'Coupon code cannot exceed 32 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    discountType: {
      type: String,
      enum: {
        values: ['percentage', 'fixed'],
        message: 'Discount type must be percentage or fixed',
      },
      required: [true, 'Discount type is required'],
    },
    discountValue: {
      type: Number,
      required: [true, 'Discount value is required'],
      min: [0, 'Discount value cannot be negative'],
      validate: {
        validator(val) {
          if (this.discountType === 'percentage') {
            return val > 0 && val <= 100;
          }
          return val > 0;
        },
        message: 'Percentage discount must be between 1 and 100, fixed discount must be > 0',
      },
    },
    maxDiscountAmount: {
      type: Number,
      min: [0, 'Max discount amount cannot be negative'],
      default: null,
    },
    minOrderAmount: {
      type: Number,
      min: [0, 'Minimum order amount cannot be negative'],
      default: 0,
    },
    startsAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    usageLimit: {
      type: Number,
      min: [1, 'Usage limit must be at least 1'],
      default: null,
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    perUserLimit: {
      type: Number,
      min: [1, 'Per-user limit must be at least 1'],
      default: null,
    },
    applicableCategories: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],
    applicableProducts: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Product',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

/**
 * Validate coupon applicability for a hydrated cart ({ items, subtotal }) and user.
 * Returns { discount, eligibleSubtotal } or throws a clear AppError.
 */
couponSchema.methods.validateForCart = async function validateForCart(cartData, user) {
  const now = new Date();

  if (!this.isActive) {
    throw new AppError('This coupon is no longer active', 400);
  }

  if (this.startsAt && now < new Date(this.startsAt)) {
    throw new AppError('This coupon is not active yet', 400);
  }

  if (this.expiresAt && now > new Date(this.expiresAt)) {
    throw new AppError('This coupon has expired', 400);
  }

  if (this.usageLimit !== null && this.usageLimit !== undefined && this.usedCount >= this.usageLimit) {
    throw new AppError('This coupon has reached its maximum usage limit', 400);
  }

  if (this.perUserLimit !== null && this.perUserLimit !== undefined && user) {
    const Order = mongoose.model('Order');
    const userUsageCount = await Order.countDocuments({
      user: user._id,
      'coupon.code': this.code,
      status: { $ne: 'cancelled' },
    });
    if (userUsageCount >= this.perUserLimit) {
      throw new AppError(
        `You have already used this coupon the maximum number of times (${this.perUserLimit})`,
        400
      );
    }
  }

  const items = cartData.items || [];
  const subtotal = round2(
    cartData.subtotal !== undefined
      ? cartData.subtotal
      : items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0)
  );

  if (subtotal <= 0 || items.length === 0) {
    throw new AppError('Cart is empty', 400);
  }

  if (this.minOrderAmount && subtotal < this.minOrderAmount) {
    throw new AppError(
      `Minimum order amount of ${this.minOrderAmount} is required to use this coupon`,
      400
    );
  }

  const hasCatRestriction =
    Array.isArray(this.applicableCategories) && this.applicableCategories.length > 0;
  const hasProdRestriction =
    Array.isArray(this.applicableProducts) && this.applicableProducts.length > 0;

  let eligibleSubtotal = subtotal;

  if (hasCatRestriction || hasProdRestriction) {
    const allowedCatSet = new Set(this.applicableCategories.map((id) => id.toString()));
    const allowedProdSet = new Set(this.applicableProducts.map((id) => id.toString()));

    eligibleSubtotal = 0;
    for (const item of items) {
      const prod = item.product;
      if (!prod) continue;
      const prodId = (prod._id || prod).toString();
      const catId = prod.category ? (prod.category._id || prod.category).toString() : null;
      const subCatId = prod.subCategory ? (prod.subCategory._id || prod.subCategory).toString() : null;

      const matchesProduct = hasProdRestriction && allowedProdSet.has(prodId);
      const matchesCategory =
        hasCatRestriction &&
        ((catId && allowedCatSet.has(catId)) || (subCatId && allowedCatSet.has(subCatId)));

      if (matchesProduct || matchesCategory) {
        eligibleSubtotal += Number(item.lineTotal || 0);
      }
    }

    eligibleSubtotal = round2(eligibleSubtotal);

    if (eligibleSubtotal <= 0) {
      throw new AppError('This coupon is not applicable to any items in your cart', 400);
    }
  }

  let discount =
    this.discountType === 'percentage'
      ? (eligibleSubtotal * this.discountValue) / 100
      : this.discountValue;

  if (this.maxDiscountAmount !== null && this.maxDiscountAmount !== undefined) {
    discount = Math.min(discount, this.maxDiscountAmount);
  }

  discount = round2(Math.min(discount, eligibleSubtotal));

  return {
    discount,
    eligibleSubtotal,
  };
};

module.exports = mongoose.model('Coupon', couponSchema);
