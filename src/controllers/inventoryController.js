const InventoryLog = require('../models/InventoryLog');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

exports.getInventoryLogs = catchAsync(async (req, res) => {
  const features = new ApiFeatures(InventoryLog, req.query, {
    searchFields: ['note'],
    defaultSort: '-createdAt',
    populate: [
      { path: 'product', select: 'name slug sku' },
      { path: 'variant', select: 'sku optionValues' },
      { path: 'performedBy', select: 'name email role' },
      { path: 'reference', select: 'orderNumber status' },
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

exports.getLowStockItems = catchAsync(async (req, res) => {
  const overrideThreshold =
    req.query.threshold !== undefined && !Number.isNaN(Number(req.query.threshold))
      ? Number(req.query.threshold)
      : null;

  const simpleFilter = {
    hasVariants: false,
    isActive: true,
    status: { $ne: 'archived' },
    ...(overrideThreshold !== null
      ? { stock: { $lte: overrideThreshold } }
      : { $expr: { $lte: ['$stock', '$lowStockThreshold'] } }),
  };

  const simpleProducts = await Product.find(simpleFilter)
    .select('name slug sku stock lowStockThreshold basePrice')
    .sort('stock')
    .lean();

  const variants = await Variant.find({ isActive: true })
    .populate({
      path: 'product',
      select: 'name slug lowStockThreshold isActive status',
      match: { isActive: true, status: { $ne: 'archived' } },
    })
    .select('product sku optionValues stock price')
    .sort('stock')
    .lean();

  const lowStockVariants = variants.filter((v) => {
    if (!v.product) return false;
    const threshold =
      overrideThreshold !== null ? overrideThreshold : v.product.lowStockThreshold ?? 5;
    return v.stock <= threshold;
  });

  return res.status(200).json({
    success: true,
    data: {
      simpleProducts,
      variants: lowStockVariants,
      totalLowStock: simpleProducts.length + lowStockVariants.length,
    },
  });
});
