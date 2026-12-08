const mongoose = require('mongoose');
const { slugify } = require('../utils/slug');

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: [true, 'Image URL is required'], trim: true },
    alt: { type: String, trim: true, default: '' },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false }
);

const optionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    values: {
      type: [{ type: String, trim: true }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Each option must have at least one value',
      },
    },
  },
  { _id: false }
);

const attributeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [180, 'Product name cannot exceed 180 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Product slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Product description is required'],
      trim: true,
      maxlength: [10000, 'Description cannot exceed 10000 characters'],
    },
    shortDescription: {
      type: String,
      trim: true,
      maxlength: [500, 'Short description cannot exceed 500 characters'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Product category is required'],
    },
    subCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    brand: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Brand',
      default: null,
      index: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    images: {
      type: [imageSchema],
      default: [],
    },
    basePrice: {
      type: Number,
      required: [true, 'Base price is required'],
      min: [0, 'Base price cannot be negative'],
    },
    salePrice: {
      type: Number,
      min: [0, 'Sale price cannot be negative'],
      default: null,
      validate: {
        validator(val) {
          if (val === null || val === undefined) return true;
          return val <= this.basePrice;
        },
        message: 'Sale price must be less than or equal to base price',
      },
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    sku: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
    },
    stock: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
    },
    lowStockThreshold: {
      type: Number,
      default: 5,
      min: [0, 'Low stock threshold cannot be negative'],
    },
    hasVariants: {
      type: Boolean,
      default: false,
    },
    options: {
      type: [optionSchema],
      default: [],
    },
    tags: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: [],
    },
    attributes: {
      type: [attributeSchema],
      default: [],
    },
    ratingsAverage: {
      type: Number,
      default: 0,
      min: [0, 'Rating cannot be below 0'],
      max: [5, 'Rating cannot exceed 5'],
      set: (val) => Math.round(val * 10) / 10,
    },
    ratingsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    gender: {
      type: String,
      enum: {
        values: ['men', 'women', 'unisex'],
        message: 'Gender must be men, women, or unisex',
      },
      default: 'unisex',
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: ['draft', 'active', 'archived'],
        message: 'Status must be draft, active, or archived',
      },
      default: 'active',
    },
    soldCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    viewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    seo: {
      title: { type: String, trim: true, maxlength: 160 },
      description: { type: String, trim: true, maxlength: 320 },
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
    },
  }
);

productSchema.index({ name: 'text', description: 'text', tags: 'text' });
productSchema.index({ category: 1, status: 1, basePrice: 1 });
productSchema.index({ status: 1, isActive: 1, isFeatured: 1 });

productSchema.virtual('discountPercent').get(function getDiscountPercent() {
  if (
    this.salePrice !== null &&
    this.salePrice !== undefined &&
    this.salePrice < this.basePrice &&
    this.basePrice > 0
  ) {
    return Math.round(((this.basePrice - this.salePrice) / this.basePrice) * 100);
  }
  return 0;
});

productSchema.virtual('inStock').get(function getInStock() {
  if (this.hasVariants && Array.isArray(this.variants) && this.variants.length > 0) {
    return this.variants.some((v) => v.isActive !== false && v.stock > 0);
  }
  return (this.stock || 0) > 0;
});

productSchema.virtual('variants', {
  ref: 'Variant',
  localField: '_id',
  foreignField: 'product',
});

productSchema.pre('validate', function generateSlug(next) {
  if (this.name && (!this.slug || this.isModified('name'))) {
    this.slug = slugify(this.name);
  }
  next();
});

module.exports = mongoose.model('Product', productSchema);
