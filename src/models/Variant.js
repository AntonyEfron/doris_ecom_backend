const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

const optionValueSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    alt: { type: String, trim: true, default: '' },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false }
);

const variantSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Parent product is required'],
      index: true,
    },
    sku: {
      type: String,
      required: [true, 'Variant SKU is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    barcode: {
      type: String,
      trim: true,
    },
    optionValues: {
      type: [optionValueSchema],
      required: [true, 'Option values are required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Variant must specify at least one option value',
      },
    },
    optionKey: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: [true, 'Variant price is required'],
      min: [0, 'Variant price cannot be negative'],
    },
    salePrice: {
      type: Number,
      default: null,
      min: [0, 'Sale price cannot be negative'],
      validate: {
        validator(val) {
          if (val === null || val === undefined) return true;
          return val <= this.price;
        },
        message: 'Variant sale price must be less than or equal to price',
      },
    },
    stock: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
    },
    images: {
      type: [imageSchema],
      default: [],
    },
    weight: {
      type: Number,
      min: [0, 'Weight cannot be negative'],
    },
    dimensions: {
      l: { type: Number, min: 0 },
      w: { type: Number, min: 0 },
      h: { type: Number, min: 0 },
    },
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
        delete ret.optionKey;
        return ret;
      },
    },
  }
);

variantSchema.index({ product: 1, optionKey: 1 }, { unique: true });

variantSchema.pre('validate', async function validateVariantOptions(next) {
  if (Array.isArray(this.optionValues)) {
    // Normalize order by option name so the unique compound index is order-independent
    this.optionValues = [...this.optionValues]
      .map((ov) => ({
        name: String(ov.name || '').trim(),
        value: String(ov.value || '').trim(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const Product = mongoose.model('Product');
  const product = await Product.findById(this.product);
  if (!product) {
    return next(new AppError('Parent product not found', 404));
  }

  if (!Array.isArray(product.options) || product.options.length === 0) {
    return next(new AppError('Parent product has no variant options defined', 400));
  }

  const productOptionMap = new Map(
    product.options.map((opt) => [opt.name.toLowerCase(), opt])
  );

  const seenNames = new Set();
  for (const ov of this.optionValues) {
    const key = ov.name.toLowerCase();
    if (seenNames.has(key)) {
      return next(new AppError(`Duplicate option '${ov.name}' in variant`, 400));
    }
    seenNames.add(key);

    const definedOpt = productOptionMap.get(key);
    if (!definedOpt) {
      return next(
        new AppError(`Option '${ov.name}' does not exist on parent product`, 400)
      );
    }

    const matchedVal = definedOpt.values.find(
      (v) => v.toLowerCase() === ov.value.toLowerCase()
    );
    if (!matchedVal) {
      return next(
        new AppError(
          `Value '${ov.value}' is not valid for option '${definedOpt.name}'. Allowed: ${definedOpt.values.join(', ')}`,
          400
        )
      );
    }

    // Canonicalize casing from product definition
    ov.name = definedOpt.name;
    ov.value = matchedVal;
  }

  if (seenNames.size !== product.options.length) {
    return next(
      new AppError(
        `Variant must provide values for all product options: ${product.options.map((o) => o.name).join(', ')}`,
        400
      )
    );
  }

  this.optionKey = this.optionValues
    .map((ov) => `${ov.name.toLowerCase()}:${ov.value.toLowerCase()}`)
    .join('|');

  return next();
});

async function syncParentHasVariants(productId) {
  if (!productId) return;
  const Variant = mongoose.model('Variant');
  const Product = mongoose.model('Product');
  const count = await Variant.countDocuments({ product: productId });
  await Product.findByIdAndUpdate(productId, { hasVariants: count > 0 });
}

variantSchema.post('save', async function onVariantSave(doc) {
  await syncParentHasVariants(doc.product);
});

variantSchema.post('findOneAndDelete', async function onVariantFindOneAndDelete(doc) {
  if (doc) {
    await syncParentHasVariants(doc.product);
  }
});

variantSchema.post('deleteOne', { document: true, query: false }, async function onVariantDeleteOne(doc) {
  if (doc) {
    await syncParentHasVariants(doc.product);
  }
});

module.exports = mongoose.model('Variant', variantSchema);
