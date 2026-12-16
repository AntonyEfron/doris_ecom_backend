const mongoose = require('mongoose');
const { slugify } = require('../utils/slug');
const AppError = require('../utils/AppError');

const ancestorSchema = new mongoose.Schema(
  {
    _id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    slug: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      unique: true,
      trim: true,
      minlength: [2, 'Category name must be at least 2 characters'],
      maxlength: [80, 'Category name cannot exceed 80 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Category slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    image: {
      type: String,
      trim: true,
    },
    imageMen: {
      type: String,
      trim: true,
    },
    imageWomen: {
      type: String,
      trim: true,
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
      index: true,
    },
    ancestors: {
      type: [ancestorSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    audience: {
      type: String,
      enum: {
        values: ['men', 'women', 'unisex'],
        message: 'Audience must be men, women, or unisex',
      },
      default: 'unisex',
      index: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    seo: {
      title: { type: String, trim: true, maxlength: 160 },
      description: { type: String, trim: true, maxlength: 320 },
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

categorySchema.index({ 'ancestors._id': 1 });
categorySchema.index({ sortOrder: 1, name: 1 });

categorySchema.pre('validate', function generateSlug(next) {
  if (this.name && (!this.slug || this.isModified('name'))) {
    this.slug = slugify(this.name);
  }
  next();
});

categorySchema.pre('save', async function maintainAncestors(next) {
  if (!this.parent) {
    this.ancestors = [];
    return next();
  }

  if (this._id && this.parent.toString() === this._id.toString()) {
    return next(new AppError('A category cannot be its own parent', 400));
  }

  const parentCat = await this.constructor.findById(this.parent);
  if (!parentCat) {
    return next(new AppError('Parent category not found', 404));
  }

  const isCycle = parentCat.ancestors.some(
    (anc) => anc._id.toString() === this._id.toString()
  );
  if (isCycle) {
    return next(new AppError('A category cannot have one of its descendants as its parent', 400));
  }

  this.ancestors = [
    ...parentCat.ancestors.map((a) => ({ _id: a._id, name: a.name, slug: a.slug })),
    { _id: parentCat._id, name: parentCat.name, slug: parentCat.slug },
  ];

  return next();
});

/**
 * Rebuild ancestors for all descendants when a category's name, slug, or parent changes.
 */
categorySchema.statics.rebuildDescendantAncestors = async function rebuildDescendantAncestors(categoryId) {
  const queue = [categoryId];
  while (queue.length > 0) {
    const parentId = queue.shift();
    const parentDoc = await this.findById(parentId);
    if (!parentDoc) continue;

    const children = await this.find({ parent: parentId });
    for (const child of children) {
      child.ancestors = [
        ...parentDoc.ancestors.map((a) => ({ _id: a._id, name: a.name, slug: a.slug })),
        { _id: parentDoc._id, name: parentDoc.name, slug: parentDoc.slug },
      ];
      await this.updateOne({ _id: child._id }, { $set: { ancestors: child.ancestors } });
      queue.push(child._id);
    }
  }
};

module.exports = mongoose.model('Category', categorySchema);
