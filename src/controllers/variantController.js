const Product = require('../models/Product');
const Variant = require('../models/Variant');
const InventoryLog = require('../models/InventoryLog');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');
const { slugify } = require('../utils/slug');

function ensureOwnership(product, user) {
  if (user.role === 'admin') return;
  if (user.role === 'vendor' && product.vendor && product.vendor.toString() === user._id.toString()) {
    return;
  }
  throw new AppError('You do not have permission to modify variants for this product', 403);
}

function cartesianOptions(options) {
  if (!options || options.length === 0) return [];
  return options.reduce(
    (acc, option) => {
      const next = [];
      for (const combo of acc) {
        for (const value of option.values) {
          next.push([...combo, { name: option.name, value }]);
        }
      }
      return next;
    },
    [[]]
  );
}

function optionKey(optionValues) {
  return [...optionValues]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((ov) => `${ov.name.toLowerCase()}:${ov.value.toLowerCase()}`)
    .join('|');
}

exports.getProductVariants = catchAsync(async (req, res, next) => {
  const productExists = await Product.exists({ _id: req.params.productId });
  if (!productExists) {
    return next(new AppError('Product not found', 404));
  }

  const features = new ApiFeatures(Variant, req.query, {
    baseFilter: { product: req.params.productId },
    searchFields: ['sku', 'barcode'],
    defaultSort: 'createdAt',
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.createVariant = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.productId);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  ensureOwnership(product, req.user);

  const variant = await Variant.create({
    ...req.body,
    product: product._id,
  });

  if (variant.stock > 0) {
    await InventoryLog.create({
      product: product._id,
      variant: variant._id,
      change: variant.stock,
      reason: 'restock',
      performedBy: req.user._id,
      balanceAfter: variant.stock,
      note: 'Initial variant stock',
    });
  }

  return res.status(201).json({
    success: true,
    data: { variant },
  });
});

exports.bulkGenerateVariants = catchAsync(async (req, res, next) => {
  const product = await Product.findById(req.params.productId);
  if (!product) {
    return next(new AppError('Product not found', 404));
  }

  ensureOwnership(product, req.user);

  if (!product.options || product.options.length === 0) {
    return next(
      new AppError('Product must define options before bulk generating variants', 400)
    );
  }

  const combinations = cartesianOptions(product.options);
  const existingVariants = await Variant.find({ product: product._id }).select('optionValues');
  const existingKeys = new Set(existingVariants.map((v) => optionKey(v.optionValues)));

  const baseSku = (
    req.body.skuPrefix ||
    product.sku ||
    slugify(product.name).toUpperCase().slice(0, 12)
  ).toUpperCase();
  const price = req.body.price !== undefined ? Number(req.body.price) : product.basePrice;
  const salePrice =
    req.body.salePrice !== undefined ? req.body.salePrice : product.salePrice;
  const stock = req.body.stock !== undefined ? Number(req.body.stock) : 0;

  const created = [];
  let skipped = 0;

  for (const combo of combinations) {
    const key = optionKey(combo);
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }

    const suffix = combo
      .map((ov) => slugify(ov.value).toUpperCase().replace(/-/g, ''))
      .join('-');
    const sku = `${baseSku}-${suffix}`;

    const variant = await Variant.create({
      product: product._id,
      sku,
      optionValues: combo,
      price,
      salePrice,
      stock,
    });

    if (variant.stock > 0) {
      await InventoryLog.create({
        product: product._id,
        variant: variant._id,
        change: variant.stock,
        reason: 'restock',
        performedBy: req.user._id,
        balanceAfter: variant.stock,
        note: 'Initial bulk variant stock',
      });
    }

    created.push(variant);
  }

  return res.status(201).json({
    success: true,
    data: {
      createdCount: created.length,
      skippedCount: skipped,
      variants: created,
    },
  });
});

exports.updateVariant = catchAsync(async (req, res, next) => {
  const variant = await Variant.findById(req.params.id);
  if (!variant) {
    return next(new AppError('Variant not found', 404));
  }

  const product = await Product.findById(variant.product);
  if (!product) {
    return next(new AppError('Parent product not found', 404));
  }

  ensureOwnership(product, req.user);

  const editableFields = [
    'sku',
    'barcode',
    'optionValues',
    'price',
    'salePrice',
    'stock',
    'images',
    'weight',
    'dimensions',
    'isActive',
  ];

  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      variant[field] = req.body[field];
    }
  }

  await variant.save();

  return res.status(200).json({
    success: true,
    data: { variant },
  });
});

exports.deleteVariant = catchAsync(async (req, res, next) => {
  const variant = await Variant.findById(req.params.id);
  if (!variant) {
    return next(new AppError('Variant not found', 404));
  }

  const product = await Product.findById(variant.product);
  if (product) {
    ensureOwnership(product, req.user);
  }

  await Variant.findOneAndDelete({ _id: variant._id });

  return res.status(204).send();
});

exports.adjustVariantStock = catchAsync(async (req, res, next) => {
  const variant = await Variant.findById(req.params.id);
  if (!variant) {
    return next(new AppError('Variant not found', 404));
  }

  const product = await Product.findById(variant.product);
  if (!product) {
    return next(new AppError('Parent product not found', 404));
  }

  ensureOwnership(product, req.user);

  const { change, stock, reason = 'manual', note } = req.body;
  if (change === undefined && stock === undefined) {
    return next(new AppError('Provide either change (delta) or stock (absolute value)', 400));
  }

  const previousStock = variant.stock || 0;
  const newStock = stock !== undefined ? Number(stock) : previousStock + Number(change);
  const delta = newStock - previousStock;

  if (newStock < 0) {
    return next(
      new AppError(`Insufficient variant stock. Current stock is ${previousStock}`, 400)
    );
  }

  variant.stock = newStock;
  await variant.save();

  if (delta !== 0) {
    await InventoryLog.create({
      product: product._id,
      variant: variant._id,
      change: delta,
      reason,
      performedBy: req.user._id,
      balanceAfter: newStock,
      note: note || `Variant stock adjusted from ${previousStock} to ${newStock}`,
    });
  }

  return res.status(200).json({
    success: true,
    data: { variant },
  });
});
