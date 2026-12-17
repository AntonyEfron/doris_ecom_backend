const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Brand = require('../models/Brand');
const Variant = require('../models/Variant');
const InventoryLog = require('../models/InventoryLog');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');
const { analyzeProductImage } = require('../services/geminiProductAnalyzer');

function ensureProductOwnership(product, user) {
  if (user.role === 'admin') return;
  if (user.role === 'vendor' && product.vendor && product.vendor.toString() === user._id.toString()) {
    return;
  }
  throw new AppError('You do not have permission to modify this product', 403);
}

exports.getAllProducts = catchAsync(async (req, res) => {
  const extraAnd = [];

  const isPrivileged = req.user && ['admin', 'vendor'].includes(req.user.role);
  if (!isPrivileged || (!req.query.status && req.query.includeArchived !== 'true')) {
    extraAnd.push({ status: 'active', isActive: true });
  }

  // Category filter including all descendants
  if (req.query.category) {
    const catParam = String(req.query.category).trim();
    const catQuery = mongoose.isValidObjectId(catParam)
      ? { _id: catParam }
      : { slug: catParam.toLowerCase() };
    const catDoc = await Category.findOne(catQuery).select('_id');
    if (!catDoc) {
      return sendPaginated(res, {
        results: 0,
        total: 0,
        page: Number(req.query.page) || 1,
        pages: 0,
        data: [],
      });
    }
    const descendants = await Category.find({
      $or: [{ _id: catDoc._id }, { 'ancestors._id': catDoc._id }],
    }).select('_id');
    const catIds = descendants.map((c) => c._id);
    extraAnd.push({ $or: [{ category: { $in: catIds } }, { subCategory: { $in: catIds } }] });
  }

  // Brand filter by ID or slug
  if (req.query.brand) {
    const brandParam = String(req.query.brand).trim();
    if (mongoose.isValidObjectId(brandParam)) {
      extraAnd.push({ brand: brandParam });
    } else {
      const brandDoc = await Brand.findOne({ slug: brandParam.toLowerCase() }).select('_id');
      if (!brandDoc) {
        return sendPaginated(res, {
          results: 0,
          total: 0,
          page: Number(req.query.page) || 1,
          pages: 0,
          data: [],
        });
      }
      extraAnd.push({ brand: brandDoc._id });
    }
  }

  // Effective price filters
  if (req.query.minPrice !== undefined && req.query.minPrice !== '') {
    const min = Number(req.query.minPrice);
    if (!Number.isNaN(min)) {
      extraAnd.push({
        $or: [
          { salePrice: { $ne: null, $gte: min } },
          { salePrice: null, basePrice: { $gte: min } },
        ],
      });
    }
  }

  if (req.query.maxPrice !== undefined && req.query.maxPrice !== '') {
    const max = Number(req.query.maxPrice);
    if (!Number.isNaN(max)) {
      extraAnd.push({
        $or: [
          { salePrice: { $ne: null, $lte: max } },
          { salePrice: null, basePrice: { $lte: max } },
        ],
      });
    }
  }

  // Stock filter (supports both simple and variant products)
  if (req.query.inStock === 'true') {
    const inStockVariantProductIds = await Variant.distinct('product', {
      isActive: true,
      stock: { $gt: 0 },
    });
    extraAnd.push({
      $or: [
        { hasVariants: false, stock: { $gt: 0 } },
        { hasVariants: true, _id: { $in: inStockVariantProductIds } },
      ],
    });
  }

  // Gender / audience filter (men or women includes unisex)
  if (req.query.gender) {
    const g = String(req.query.gender).trim().toLowerCase();
    if (g === 'men' || g === 'women') {
      extraAnd.push({ gender: { $in: [g, 'unisex'] } });
    } else if (g === 'unisex') {
      extraAnd.push({ gender: 'unisex' });
    }
  }

  // Tags filter
  if (req.query.tags) {
    const tagList = String(req.query.tags)
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (tagList.length > 0) {
      extraAnd.push({ tags: { $in: tagList } });
    }
  }

  // Map rating[...] alias to ratingsAverage[...]
  const normalizedQuery = { ...req.query };
  if (normalizedQuery.rating !== undefined) {
    normalizedQuery.ratingsAverage = normalizedQuery.rating;
    delete normalizedQuery.rating;
  }

  const additionalFilter = extraAnd.length > 0 ? { $and: extraAnd } : {};

  const features = new ApiFeatures(Product, normalizedQuery, {
    reservedFields: [
      'category',
      'brand',
      'minPrice',
      'maxPrice',
      'inStock',
      'tags',
      'gender',
      'includeArchived',
    ],
    searchFields: ['name', 'description', 'shortDescription', 'tags', 'sku'],
    defaultSort: '-createdAt',
    populate: [
      { path: 'category', select: 'name slug audience' },
      { path: 'brand', select: 'name slug logo' },
      { path: 'variants', match: { isActive: true }, select: '-__v' },
    ],
  })
    .filter(additionalFilter)
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getFeaturedProducts = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Product, req.query, {
    baseFilter: { isFeatured: true, status: 'active', isActive: true },
    searchFields: ['name', 'description', 'tags'],
    defaultSort: '-soldCount -ratingsAverage',
    populate: [
      { path: 'category', select: 'name slug' },
      { path: 'brand', select: 'name slug' },
      { path: 'variants', match: { isActive: true }, select: '-__v' },
    ],
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getProduct = catchAsync(async (req, res, next) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug }
    : { slug: idOrSlug.toLowerCase() };

  const product = await Product.findOneAndUpdate(
    query,
    { $inc: { viewCount: 1 } },
    { new: true }
  )
    .populate('category', 'name slug ancestors')
    .populate('subCategory', 'name slug')
    .populate('brand', 'name slug logo')
    .populate({ path: 'variants', match: { isActive: true }, select: '-__v' });

  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { product },
  });
});

exports.analyzeProductAi = catchAsync(async (req, res, next) => {
  const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];

  const resolveMime = (fileObj) => {
    let mType = fileObj?.mimetype || 'image/jpeg';
    if (!mType || mType === 'application/octet-stream') {
      const ext = (fileObj?.originalname || '').toLowerCase();
      if (ext.endsWith('.png')) mType = 'image/png';
      else if (ext.endsWith('.webp')) mType = 'image/webp';
      else if (ext.endsWith('.heic') || ext.endsWith('.heif')) mType = 'image/heic';
      else mType = 'image/jpeg';
    }
    return mType;
  };

  let imageInput = null;
  let mimeType = 'image/jpeg';

  if (files.length > 0) {
    const buffers = files
      .filter((f) => f.buffer && f.buffer.length > 0)
      .map((f) => ({ buffer: f.buffer, mimetype: resolveMime(f) }));

    if (buffers.length === 0) {
      return next(new AppError('Uploaded image file is empty. Please re-select the photo.', 400));
    }
    imageInput = buffers.length === 1 ? buffers[0].buffer : buffers;
    mimeType = buffers[0].mimetype;
  } else if (req.body.image && typeof req.body.image === 'string') {
    imageInput = req.body.image;
    if (req.body.mimeType) mimeType = req.body.mimeType;
  }

  if (!imageInput) {
    return next(new AppError('Please attach a product photo for AI analysis.', 400));
  }

  const aiMetadata = await analyzeProductImage(imageInput, mimeType);
  return res.status(200).json({
    success: true,
    data: aiMetadata,
  });
});

exports.getRelatedProducts = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id).select('category tags');
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  const limit = Math.min(parseInt(req.query.limit, 10) || 8, 20);
  const orConditions = [{ category: product.category }];
  if (product.tags && product.tags.length > 0) {
    orConditions.push({ tags: { $in: product.tags } });
  }

  const related = await Product.find({
    _id: { $ne: product._id },
    status: 'active',
    isActive: true,
    $or: orConditions,
  })
    .sort('-ratingsAverage -soldCount')
    .limit(limit)
    .populate('category', 'name slug')
    .populate('brand', 'name slug');

  return res.status(200).json({
    success: true,
    results: related.length,
    data: related,
  });
});

exports.createProduct = catchAsync(async (req, res, next) => {
  const catExists = await Category.exists({ _id: req.body.category });
  if (!catExists) {
    return next(new AppError('Category not found', 404));
  }

  if (req.body.subCategory) {
    const subExists = await Category.exists({ _id: req.body.subCategory });
    if (!subExists) {
      return next(new AppError('Subcategory not found', 404));
    }
  }

  if (req.body.brand) {
    const brandExists = await Brand.exists({ _id: req.body.brand });
    if (!brandExists) {
      return next(new AppError('Brand not found', 404));
    }
  }

  const vendorId =
    req.user.role === 'vendor' ? req.user._id : req.body.vendor || req.user._id;

  const product = await Product.create({
    ...req.body,
    vendor: vendorId,
  });

  if (product.stock > 0 && !product.hasVariants) {
    await InventoryLog.create({
      product: product._id,
      change: product.stock,
      reason: 'restock',
      performedBy: req.user._id,
      balanceAfter: product.stock,
      note: 'Initial product stock',
    });
  }

  return res.status(201).json({
    success: true,
    data: { product },
  });
});

exports.updateProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  ensureProductOwnership(product, req.user);

  const editableFields = [
    'name',
    'description',
    'shortDescription',
    'category',
    'subCategory',
    'brand',
    'images',
    'basePrice',
    'salePrice',
    'currency',
    'sku',
    'stock',
    'lowStockThreshold',
    'options',
    'tags',
    'attributes',
    'isFeatured',
    'isActive',
    'gender',
    'status',
    'seo',
  ];

  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      product[field] = req.body[field];
    }
  }

  await product.save();

  return res.status(200).json({
    success: true,
    data: { product },
  });
});

exports.analyzeProductAi = catchAsync(async (req, res, next) => {
  const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];

  const resolveMime = (fileObj) => {
    let mType = fileObj?.mimetype || 'image/jpeg';
    if (!mType || mType === 'application/octet-stream') {
      const ext = (fileObj?.originalname || '').toLowerCase();
      if (ext.endsWith('.png')) mType = 'image/png';
      else if (ext.endsWith('.webp')) mType = 'image/webp';
      else if (ext.endsWith('.heic') || ext.endsWith('.heif')) mType = 'image/heic';
      else mType = 'image/jpeg';
    }
    return mType;
  };

  let imageInput = null;
  let mimeType = 'image/jpeg';

  if (files.length > 0) {
    const buffers = files
      .filter((f) => f.buffer && f.buffer.length > 0)
      .map((f) => ({ buffer: f.buffer, mimetype: resolveMime(f) }));

    if (buffers.length === 0) {
      return next(new AppError('Uploaded image file is empty. Please re-select the photo.', 400));
    }
    imageInput = buffers.length === 1 ? buffers[0].buffer : buffers;
    mimeType = buffers[0].mimetype;
  } else if (req.body.image && typeof req.body.image === 'string') {
    imageInput = req.body.image;
    if (req.body.mimeType) mimeType = req.body.mimeType;
  }

  if (!imageInput) {
    return next(new AppError('Please attach a product photo for AI analysis.', 400));
  }

  const aiMetadata = await analyzeProductImage(imageInput, mimeType);
  return res.status(200).json({
    success: true,
    data: aiMetadata,
  });
});

exports.deleteProduct = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  ensureProductOwnership(product, req.user);

  product.status = 'archived';
  product.isActive = false;
  await product.save();

  return res.status(200).json({
    success: true,
    data: { product, message: 'Product archived successfully' },
  });
});

exports.bulkDeleteProducts = catchAsync(async (req, res, next) => {
  const { ids, mode = 'delete' } = req.body;
  const uniqueIds = [...new Set(ids.map(String))];

  const products = await Product.find({ _id: { $in: uniqueIds } });
  if (products.length === 0) {
    return next(new AppError('No matching products found', 404));
  }

  for (const product of products) {
    ensureProductOwnership(product, req.user);
  }

  let deletedCount = 0;
  let archivedCount = 0;

  if (mode === 'archive') {
    const result = await Product.updateMany(
      { _id: { $in: products.map((p) => p._id) } },
      { $set: { status: 'archived', isActive: false } }
    );
    archivedCount = result.modifiedCount || products.length;
  } else {
    const foundIds = products.map((p) => p._id);
    const referencedOrders = await Order.distinct('items.product', {
      'items.product': { $in: foundIds },
    });
    const referencedSet = new Set(referencedOrders.map((id) => id.toString()));

    const toArchiveIds = [];
    const toDeleteIds = [];

    for (const p of products) {
      if (referencedSet.has(p._id.toString())) {
        toArchiveIds.push(p._id);
      } else {
        toDeleteIds.push(p._id);
      }
    }

    if (toArchiveIds.length > 0) {
      await Product.updateMany(
        { _id: { $in: toArchiveIds } },
        { $set: { status: 'archived', isActive: false } }
      );
      archivedCount = toArchiveIds.length;
    }

    if (toDeleteIds.length > 0) {
      await Promise.all([
        Variant.deleteMany({ product: { $in: toDeleteIds } }),
        Review.deleteMany({ product: { $in: toDeleteIds } }),
        InventoryLog.deleteMany({ product: { $in: toDeleteIds } }),
        Cart.updateMany({}, { $pull: { items: { product: { $in: toDeleteIds } } } }),
        Wishlist.updateMany({}, { $pull: { products: { $in: toDeleteIds } } }),
      ]);
      const delRes = await Product.deleteMany({ _id: { $in: toDeleteIds } });
      deletedCount = delRes.deletedCount || 0;
    }
  }

  return res.status(200).json({
    success: true,
    data: {
      deletedCount,
      archivedCount,
    },
  });
});

exports.adjustProductStock = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  ensureProductOwnership(product, req.user);

  if (product.hasVariants) {
    return next(
      new AppError(
        'This product uses variants. Update stock on individual variants via /variants/:id/stock.',
        400
      )
    );
  }

  const { change, stock, reason = 'manual', note } = req.body;
  if (change === undefined && stock === undefined) {
    return next(new AppError('Provide either change (delta) or stock (absolute value)', 400));
  }

  const previousStock = product.stock || 0;
  const newStock = stock !== undefined ? Number(stock) : previousStock + Number(change);
  const delta = newStock - previousStock;

  if (newStock < 0) {
    return next(
      new AppError(`Insufficient stock. Current stock is ${previousStock}`, 400)
    );
  }

  product.stock = newStock;
  await product.save();

  if (delta !== 0) {
    await InventoryLog.create({
      product: product._id,
      change: delta,
      reason,
      performedBy: req.user._id,
      balanceAfter: newStock,
      note: note || `Stock adjusted from ${previousStock} to ${newStock}`,
    });
  }

  return res.status(200).json({
    success: true,
    data: { product },
  });
});

exports.analyzeProductAi = catchAsync(async (req, res, next) => {
  const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];

  const resolveMime = (fileObj) => {
    let mType = fileObj?.mimetype || 'image/jpeg';
    if (!mType || mType === 'application/octet-stream') {
      const ext = (fileObj?.originalname || '').toLowerCase();
      if (ext.endsWith('.png')) mType = 'image/png';
      else if (ext.endsWith('.webp')) mType = 'image/webp';
      else if (ext.endsWith('.heic') || ext.endsWith('.heif')) mType = 'image/heic';
      else mType = 'image/jpeg';
    }
    return mType;
  };

  let imageInput = null;
  let mimeType = 'image/jpeg';

  if (files.length > 0) {
    const buffers = files
      .filter((f) => f.buffer && f.buffer.length > 0)
      .map((f) => ({ buffer: f.buffer, mimetype: resolveMime(f) }));

    if (buffers.length === 0) {
      return next(new AppError('Uploaded image file is empty. Please re-select the photo.', 400));
    }
    imageInput = buffers.length === 1 ? buffers[0].buffer : buffers;
    mimeType = buffers[0].mimetype;
  } else if (req.body.image && typeof req.body.image === 'string') {
    imageInput = req.body.image;
    if (req.body.mimeType) mimeType = req.body.mimeType;
  }

  if (!imageInput) {
    return next(new AppError('Please attach a product photo for AI analysis.', 400));
  }

  const aiMetadata = await analyzeProductImage(imageInput, mimeType);
  return res.status(200).json({
    success: true,
    data: aiMetadata,
  });
});
