const mongoose = require('mongoose');
const Brand = require('../models/Brand');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { ApiFeatures, sendPaginated } = require('../utils/apiFeatures');

exports.getAllBrands = catchAsync(async (req, res) => {
  const features = new ApiFeatures(Brand, req.query, {
    searchFields: ['name', 'description'],
    defaultSort: 'name',
  })
    .filter()
    .search()
    .sort()
    .limitFields()
    .paginate();

  const result = await features.execute();
  return sendPaginated(res, result);
});

exports.getBrand = catchAsync(async (req, res, next) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { _id: idOrSlug }
    : { slug: idOrSlug.toLowerCase() };

  const brand = await Brand.findOne(query);
  if (!brand) {
    return next(new AppError('Brand not found', 404));
  }

  return res.status(200).json({
    success: true,
    data: { brand },
  });
});

exports.createBrand = catchAsync(async (req, res) => {
  const brand = await Brand.create({
    name: req.body.name,
    logo: req.body.logo,
    description: req.body.description,
    website: req.body.website,
    isActive: req.body.isActive !== undefined ? req.body.isActive : true,
  });

  return res.status(201).json({
    success: true,
    data: { brand },
  });
});

exports.updateBrand = catchAsync(async (req, res, next) => {
  const brand = await Brand.findById(req.params.id);
  if (!brand) {
    return next(new AppError('Brand not found', 404));
  }

  for (const field of ['name', 'logo', 'description', 'website', 'isActive']) {
    if (req.body[field] !== undefined) {
      brand[field] = req.body[field];
    }
  }

  await brand.save();

  return res.status(200).json({
    success: true,
    data: { brand },
  });
});

exports.deleteBrand = catchAsync(async (req, res, next) => {
  const brand = await Brand.findById(req.params.id);
  if (!brand) {
    return next(new AppError('Brand not found', 404));
  }

  const isReferenced = await Product.exists({ brand: brand._id });
  if (isReferenced) {
    brand.isActive = false;
    await brand.save();
    return res.status(200).json({
      success: true,
      data: {
        brand,
        message: 'Brand is referenced by products and has been deactivated instead of deleted.',
      },
    });
  }

  await brand.deleteOne();
  return res.status(204).send();
});
