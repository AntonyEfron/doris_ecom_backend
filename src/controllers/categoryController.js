const mongoose = require('mongoose');
const Category = require('../models/Category');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

function buildCategoryTree(categories) {
  const map = new Map();
  const roots = [];

  for (const cat of categories) {
    map.set(cat._id.toString(), { ...cat, children: [] });
  }

  for (const cat of categories) {
    const node = map.get(cat._id.toString());
    if (cat.parent && map.has(cat.parent.toString())) {
      map.get(cat.parent.toString()).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

exports.getAllCategories = catchAsync(async (req, res) => {
  if (req.query.tree === 'true') {
    const filter = {};
    if (req.query.isActive !== undefined) {
      filter.isActive = req.query.isActive === 'true';
    }
    const categories = await Category.find(filter)
      .sort('sortOrder name')
      .select('-__v')
      .lean();
    const tree = buildCategoryTree(categories);
    return res.status(200).json({
      success: true,
      results: tree.length,
      total: categories.length,
      page: 1,
      pages: 1,
      data: tree,
    });
  }

  const features = new ApiFeatures(Category, req.query, {
    reservedFields: ['tree'],
    searchFields: ['name', 'description'],
    defaultSort: 'sortOrder name',
    populate: { path: 'parent', select: 'name slug' },
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getCategory = catchAsync(async (req, res, next) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug }
    : { slug: idOrSlug.toLowerCase() };

  const category = await Category.findOne(query).populate('parent', 'name slug');
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  const children = await Category.find({ parent: category._id, isActive: true })
    .sort('sortOrder name')
    .select('name slug image sortOrder');

  return res.status(200).json({
    success: true,
    data: {
      category,
      children,
    },
  });
});

exports.createCategory = catchAsync(async (req, res) => {
  const category = await Category.create({
    name: req.body.name,
    description: req.body.description,
    image: req.body.image,
    parent: req.body.parent || null,
    isActive: req.body.isActive !== undefined ? req.body.isActive : true,
    sortOrder: req.body.sortOrder || 0,
    seo: req.body.seo,
  });

  return res.status(201).json({
    success: true,
    data: { category },
  });
});

exports.updateCategory = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  const needsDescendantRebuild =
    (req.body.name !== undefined && req.body.name !== category.name) ||
    (req.body.parent !== undefined &&
      String(req.body.parent || '') !== String(category.parent || ''));

  const editableFields = ['name', 'description', 'image', 'parent', 'isActive', 'sortOrder', 'seo'];
  for (const field of editableFields) {
    if (req.body[field] !== undefined) {
      category[field] = req.body[field];
    }
  }

  await category.save();

  if (needsDescendantRebuild) {
    await Category.rebuildDescendantAncestors(category._id);
  }

  return res.status(200).json({
    success: true,
    data: { category },
  });
});

exports.deleteCategory = catchAsync(async (req, res, next) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    return next(new AppError('Category not found', 404));
  }

  const [hasChildren, hasProducts] = await Promise.all([
    Category.exists({ parent: category._id }),
    Product.exists({ $or: [{ category: category._id }, { subCategory: category._id }] }),
  ]);

  if (hasChildren) {
    return next(
      new AppError(
        'Cannot delete category that has subcategories. Remove subcategories or deactivate it instead.',
        409
      )
    );
  }

  if (hasProducts) {
    return next(
      new AppError(
        'Cannot delete category that has products assigned. Reassign products or deactivate it instead.',
        409
      )
    );
  }

  await category.deleteOne();
  return res.status(204).send();
});
