require('dotenv').config();

const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Address = require('../models/Address');
const Category = require('../models/Category');
const Brand = require('../models/Brand');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Coupon = require('../models/Coupon');
const InventoryLog = require('../models/InventoryLog');
const Banner = require('../models/Banner');
const { slugify } = require('./slug');

function cartesianOptions(options) {
  return options.reduce(
    (acc, opt) => {
      const next = [];
      for (const combo of acc) {
        for (const value of opt.values) {
          next.push([...combo, { name: opt.name, value }]);
        }
      }
      return next;
    },
    [[]]
  );
}

async function seedDatabase() {
  await Promise.all([
    User.deleteMany({}),
    Address.deleteMany({}),
    Category.deleteMany({}),
    Brand.deleteMany({}),
    Product.deleteMany({}),
    Variant.deleteMany({}),
    Cart.deleteMany({}),
    Wishlist.deleteMany({}),
    Order.deleteMany({}),
    Review.deleteMany({}),
    Coupon.deleteMany({}),
    InventoryLog.deleteMany({}),
    Banner.deleteMany({}),
  ]);

  // 1. Users: 1 Admin, 2 Customers
  const admin = await User.create({
    name: 'Platform Admin',
    email: 'admin@example.com',
    password: 'Admin@12345',
    phone: '+91-9800000001',
    role: 'admin',
    isEmailVerified: true,
  });

  const customer1 = await User.create({
    name: 'Aarav Sharma',
    email: 'aarav@example.com',
    password: 'Customer@123',
    phone: '+91-9800000002',
    role: 'customer',
    isEmailVerified: true,
  });

  const customer2 = await User.create({
    name: 'Priya Nair',
    email: 'priya@example.com',
    password: 'Customer@123',
    phone: '+91-9800000003',
    role: 'customer',
    isEmailVerified: true,
  });

  // Addresses for customers
  const addr1 = await Address.create({
    user: customer1._id,
    fullName: 'Aarav Sharma',
    phone: '+91-9800000002',
    line1: '42 MG Road, Indiranagar',
    line2: 'Near Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    country: 'India',
    type: 'home',
    isDefault: true,
  });

  await Address.create({
    user: customer2._id,
    fullName: 'Priya Nair',
    phone: '+91-9800000003',
    line1: '18 Marine Drive',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400020',
    country: 'India',
    type: 'work',
    isDefault: true,
  });

  // 2. Brands
  const [brandLoom, brandAether] = await Brand.create([
    {
      name: 'Loom & Thread',
      description: 'Contemporary everyday apparel crafted with breathable organic fabrics.',
      website: 'https://loomandthread.example.com',
    },
    {
      name: 'Aether Tech',
      description: 'Minimalist consumer audio and smart desk essentials.',
      website: 'https://aethertech.example.com',
    },
  ]);

  // 3. 3-Level Category Tree
  const catApparel = await Category.create({
    name: 'Apparel',
    description: 'Clothing and footwear for everyday wear',
    sortOrder: 1,
  });
  const catElectronics = await Category.create({
    name: 'Electronics',
    description: 'Consumer audio, peripherals, and accessories',
    sortOrder: 2,
  });

  // Level 2
  const catMens = await Category.create({
    name: "Men's Clothing",
    description: 'Curated essentials for men',
    parent: catApparel._id,
    sortOrder: 1,
  });
  const catAudio = await Category.create({
    name: 'Audio & Headphones',
    description: 'Headphones, earbuds, and portable speakers',
    parent: catElectronics._id,
    sortOrder: 1,
  });

  // Level 3
  const catTshirts = await Category.create({
    name: 'T-Shirts & Tops',
    description: 'Crewnecks, polos, and hoodies',
    parent: catMens._id,
    sortOrder: 1,
  });
  const catEarbuds = await Category.create({
    name: 'Wireless Earbuds',
    description: 'True wireless noise-cancelling earbuds',
    parent: catAudio._id,
    sortOrder: 1,
  });

  // 4. 10 Products (4 with variants + 6 simple)
  const variantProductsSpec = [
    {
      name: 'Organic Cotton Crewneck T-Shirt',
      description: 'Soft 180 GSM combed organic cotton t-shirt with a tailored everyday fit.',
      shortDescription: '180 GSM organic cotton crewneck tee',
      category: catTshirts._id,
      brand: brandLoom._id,
      basePrice: 899,
      salePrice: 699,
      isFeatured: true,
      tags: ['cotton', 'tshirt', 'casual', 'apparel'],
      options: [
        { name: 'Color', values: ['Black', 'Olive'] },
        { name: 'Size', values: ['M', 'L'] },
      ],
      skuPrefix: 'LMT-TEE',
      variantStock: 25,
    },
    {
      name: 'Heavyweight Fleece Pullover Hoodie',
      description: 'Warm 380 GSM brushed fleece hoodie with ribbed cuffs and kangaroo pocket.',
      shortDescription: '380 GSM brushed fleece hoodie',
      category: catTshirts._id,
      brand: brandLoom._id,
      basePrice: 2499,
      salePrice: 1999,
      isFeatured: true,
      tags: ['hoodie', 'winter', 'fleece', 'apparel'],
      options: [
        { name: 'Color', values: ['Charcoal', 'Navy'] },
        { name: 'Size', values: ['M', 'L'] },
      ],
      skuPrefix: 'LMT-HD',
      variantStock: 18,
    },
    {
      name: 'Oxford Button-Down Linen Shirt',
      description: 'Breathable cotton-linen weave shirt suited for work and weekend travel.',
      shortDescription: 'Cotton-linen button-down shirt',
      category: catMens._id,
      brand: brandLoom._id,
      basePrice: 1899,
      salePrice: null,
      isFeatured: false,
      tags: ['shirt', 'linen', 'formal', 'apparel'],
      options: [
        { name: 'Color', values: ['White', 'Sky Blue'] },
        { name: 'Size', values: ['M', 'L'] },
      ],
      skuPrefix: 'LMT-SH',
      variantStock: 15,
    },
    {
      name: 'Aether Pulse ANC Wireless Earbuds',
      description: 'Active noise cancelling true wireless earbuds with 36-hour battery life and USB-C fast charge.',
      shortDescription: 'ANC TWS earbuds with 36h battery',
      category: catEarbuds._id,
      brand: brandAether._id,
      basePrice: 4999,
      salePrice: 3999,
      isFeatured: true,
      tags: ['earbuds', 'anc', 'wireless', 'audio'],
      options: [
        { name: 'Color', values: ['Matte Black', 'Silver'] },
      ],
      skuPrefix: 'AET-PLS',
      variantStock: 30,
    },
  ];

  const createdProducts = [];
  const createdVariants = [];

  for (const spec of variantProductsSpec) {
    const product = await Product.create({
      name: spec.name,
      description: spec.description,
      shortDescription: spec.shortDescription,
      category: spec.category,
      brand: spec.brand,
      vendor: admin._id,
      basePrice: spec.basePrice,
      salePrice: spec.salePrice,
      options: spec.options,
      tags: spec.tags,
      isFeatured: spec.isFeatured,
      images: [
        {
          url: `https://cdn.example.com/products/${slugify(spec.name)}.jpg`,
          alt: spec.name,
          isPrimary: true,
        },
      ],
      attributes: [{ key: 'Warranty', value: '1 Year' }],
    });

    const combos = cartesianOptions(spec.options);
    for (const combo of combos) {
      const suffix = combo
        .map((ov) => slugify(ov.value).toUpperCase().replace(/-/g, ''))
        .join('-');
      const variant = await Variant.create({
        product: product._id,
        sku: `${spec.skuPrefix}-${suffix}`,
        optionValues: combo,
        price: spec.basePrice,
        salePrice: spec.salePrice,
        stock: spec.variantStock,
      });

      await InventoryLog.create({
        product: product._id,
        variant: variant._id,
        change: variant.stock,
        reason: 'restock',
        performedBy: admin._id,
        balanceAfter: variant.stock,
        note: 'Initial seed stock',
      });

      createdVariants.push(variant);
    }

    const refreshed = await Product.findById(product._id);
    createdProducts.push(refreshed);
  }

  const simpleProductsSpec = [
    {
      name: 'Aether Studio Over-Ear Headphones',
      description: 'Closed-back Bluetooth 5.3 studio headphones with 40mm dynamic drivers.',
      shortDescription: 'Wireless over-ear studio headphones',
      category: catAudio._id,
      brand: brandAether._id,
      basePrice: 7999,
      salePrice: 6499,
      sku: 'AET-STD-01',
      stock: 20,
      isFeatured: true,
      tags: ['headphones', 'bluetooth', 'studio', 'audio'],
    },
    {
      name: 'Aether Soundbar Mini Desk Speaker',
      description: 'Compact USB-C and Bluetooth desk speaker with rich dual-driver stereo.',
      shortDescription: 'Compact USB-C desk speaker',
      category: catAudio._id,
      brand: brandAether._id,
      basePrice: 3499,
      salePrice: 2999,
      sku: 'AET-SPK-02',
      stock: 14,
      isFeatured: false,
      tags: ['speaker', 'desk', 'audio'],
    },
    {
      name: 'Aether 65W GaN Fast Charger',
      description: 'Dual USB-C + USB-A 65W Gallium Nitride travel charger for laptops and phones.',
      shortDescription: '65W 3-port GaN charger',
      category: catElectronics._id,
      brand: brandAether._id,
      basePrice: 2499,
      salePrice: 1899,
      sku: 'AET-CHG-03',
      stock: 40,
      isFeatured: false,
      tags: ['charger', 'gan', 'usbc'],
    },
    {
      name: 'Aether Braided USB-C Cable 2m',
      description: '100W PD nylon-braided USB-C to USB-C cable with aluminum connectors.',
      shortDescription: '100W braided USB-C cable',
      category: catElectronics._id,
      brand: brandAether._id,
      basePrice: 599,
      salePrice: 449,
      sku: 'AET-CBL-04',
      stock: 60,
      isFeatured: false,
      tags: ['cable', 'usbc', 'accessories'],
    },
    {
      name: 'Loom Canvas Everyday Tote Bag',
      description: 'Heavy 16oz organic cotton canvas tote with inner laptop sleeve.',
      shortDescription: '16oz organic canvas tote bag',
      category: catApparel._id,
      brand: brandLoom._id,
      basePrice: 1299,
      salePrice: 999,
      sku: 'LMT-TOT-05',
      stock: 35,
      isFeatured: false,
      tags: ['tote', 'bag', 'canvas'],
    },
    {
      name: 'Loom Merino Wool Beanie',
      description: 'Soft itch-free merino wool ribbed beanie for cool weather.',
      shortDescription: 'Merino wool ribbed beanie',
      category: catApparel._id,
      brand: brandLoom._id,
      basePrice: 999,
      salePrice: null,
      sku: 'LMT-BNE-06',
      stock: 4,
      lowStockThreshold: 5,
      isFeatured: false,
      tags: ['beanie', 'wool', 'winter'],
    },
  ];

  for (const spec of simpleProductsSpec) {
    const product = await Product.create({
      ...spec,
      vendor: admin._id,
      images: [
        {
          url: `https://cdn.example.com/products/${slugify(spec.name)}.jpg`,
          alt: spec.name,
          isPrimary: true,
        },
      ],
    });

    await InventoryLog.create({
      product: product._id,
      change: product.stock,
      reason: 'restock',
      performedBy: admin._id,
      balanceAfter: product.stock,
      note: 'Initial seed stock',
    });

    createdProducts.push(product);
  }

  // 5. Coupons (2)
  const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  await Coupon.create([
    {
      code: 'WELCOME10',
      description: '10% off up to ₹500 on orders above ₹500',
      discountType: 'percentage',
      discountValue: 10,
      maxDiscountAmount: 500,
      minOrderAmount: 500,
      expiresAt: nextYear,
      usageLimit: 1000,
      perUserLimit: 3,
      isActive: true,
    },
    {
      code: 'FLAT200',
      description: 'Flat ₹200 off on orders above ₹1000',
      discountType: 'fixed',
      discountValue: 200,
      minOrderAmount: 1000,
      expiresAt: nextYear,
      usageLimit: 500,
      perUserLimit: 2,
      isActive: true,
    },
  ]);

  // 6. Sample delivered order + Reviews
  const firstVariant = createdVariants[0];
  const firstProduct = createdProducts[0];
  const secondProduct = createdProducts[4];

  const deliveredOrder = await Order.create({
    user: customer1._id,
    items: [
      {
        product: firstProduct._id,
        variant: firstVariant._id,
        name: firstProduct.name,
        sku: firstVariant.sku,
        image: firstProduct.images[0]?.url || '',
        optionValues: firstVariant.optionValues,
        price: firstVariant.salePrice || firstVariant.price,
        quantity: 1,
        lineTotal: firstVariant.salePrice || firstVariant.price,
      },
    ],
    shippingAddress: {
      fullName: addr1.fullName,
      phone: addr1.phone,
      line1: addr1.line1,
      line2: addr1.line2,
      city: addr1.city,
      state: addr1.state,
      postalCode: addr1.postalCode,
      country: addr1.country,
      type: addr1.type,
    },
    billingAddress: {
      fullName: addr1.fullName,
      phone: addr1.phone,
      line1: addr1.line1,
      line2: addr1.line2,
      city: addr1.city,
      state: addr1.state,
      postalCode: addr1.postalCode,
      country: addr1.country,
      type: addr1.type,
    },
    pricing: {
      subtotal: 699,
      discount: 0,
      shipping: 99,
      tax: 125.82,
      total: 923.82,
    },
    payment: {
      method: 'upi',
      status: 'paid',
      transactionId: 'TXN-SEED-001',
      paidAt: new Date(),
    },
    status: 'delivered',
    deliveredAt: new Date(),
    statusHistory: [
      { status: 'pending', note: 'Order placed', changedBy: customer1._id },
      { status: 'delivered', note: 'Delivered to customer', changedBy: admin._id },
    ],
  });

  await Review.create({
    product: firstProduct._id,
    user: customer1._id,
    order: deliveredOrder._id,
    rating: 5,
    title: 'Super comfortable organic fabric',
    comment: 'Great fit and soft cotton feel even after multiple washes.',
    isVerifiedPurchase: true,
    isApproved: true,
  });

  await Review.create({
    product: firstProduct._id,
    user: customer2._id,
    rating: 4,
    title: 'Nice everyday tee',
    comment: 'Good stitching and true to size.',
    isVerifiedPurchase: false,
    isApproved: true,
  });

  await Review.create({
    product: secondProduct._id,
    user: customer2._id,
    rating: 5,
    title: 'Crisp studio sound',
    comment: 'Battery lasts forever and ANC blocks out commute noise cleanly.',
    isVerifiedPurchase: false,
    isApproved: true,
  });

  // 7. Banner
  await Banner.create({
    title: 'Winter Essentials & ANC Audio Sale',
    image: 'https://cdn.example.com/banners/winter-sale.jpg',
    link: '/products?isFeatured=true',
    position: 'hero',
    isActive: true,
  });

  return {
    users: 3,
    brands: 2,
    categories: 6,
    products: createdProducts.length,
    variants: createdVariants.length,
    coupons: 2,
    reviews: 3,
  };
}

if (require.main === module) {
  connectDB()
    .then(seedDatabase)
    .then((summary) => {
      console.log('\n[SEED] Database seeded successfully:', summary);
      console.log('\n--- Demo Credentials ---');
      console.log('Admin:      admin@example.com / Admin@12345');
      console.log('Customer 1: aarav@example.com / Customer@123');
      console.log('Customer 2: priya@example.com / Customer@123');
      console.log('Coupons:    WELCOME10, FLAT200\n');
    })
    .catch((err) => {
      console.error('[SEED ERROR]', err);
      process.exitCode = 1;
    })
    .finally(() => disconnectDB());
}

module.exports = { seedDatabase };
