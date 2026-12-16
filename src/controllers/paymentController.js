const mongoose = require('mongoose');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Coupon = require('../models/Coupon');
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const InventoryLog = require('../models/InventoryLog');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { isReplicaSet } = require('../config/db');
const {
  isRazorpayConfigured,
  getRazorpayClient,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} = require('../config/razorpay');
const { round2, getEffectivePrice, calculateTotals } = require('../services/pricingService');

async function buildValidatedItems(rawItems = [], couponCode = null, user = null) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError('At least one item is required for checkout', 400);
  }

  const orderItems = [];
  let subtotal = 0;

  for (const entry of rawItems) {
    const qty = Number(entry.quantity || 1);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new AppError('Item quantity must be a positive integer', 400);
    }

    const idOrSlug = String(entry.productId || '').trim();
    const productQuery = mongoose.isValidObjectId(idOrSlug)
      ? { _id: idOrSlug }
      : { slug: idOrSlug.toLowerCase() };

    const product = await Product.findOne(productQuery);
    if (!product || !product.isActive || product.status !== 'active') {
      throw new AppError('One or more selected products are unavailable', 404);
    }

    let variant = null;
    if (product.hasVariants) {
      if (!entry.variantId) {
        throw new AppError(`Please select a variant for "${product.name}"`, 400);
      }
      variant = await Variant.findOne({
        _id: entry.variantId,
        product: product._id,
        isActive: true,
      });
      if (!variant) {
        throw new AppError(`Selected variant for "${product.name}" is unavailable`, 404);
      }
    }

    const available = variant ? variant.stock : product.stock;
    if (available < qty) {
      throw new AppError(
        `Insufficient stock for "${product.name}". Only ${available} available.`,
        409
      );
    }

    const unitPrice = getEffectivePrice(product, variant);
    const lineTotal = round2(unitPrice * qty);
    subtotal = round2(subtotal + lineTotal);

    const primaryImage =
      (variant && variant.images?.[0]?.url) ||
      (product.images?.find((i) => i.isPrimary) || product.images?.[0])?.url ||
      '';

    orderItems.push({
      product: product._id,
      variant: variant ? variant._id : null,
      name: product.name,
      sku: (variant && variant.sku) || product.sku || '',
      image: primaryImage,
      optionValues: variant ? variant.optionValues : [],
      price: unitPrice,
      quantity: qty,
      lineTotal,
      productDoc: product,
    });
  }

  let couponDoc = null;
  let discount = 0;
  let couponSnapshot;

  if (couponCode) {
    couponDoc = await Coupon.findOne({ code: String(couponCode).trim().toUpperCase() });
    if (!couponDoc) {
      throw new AppError('Coupon code not found', 404);
    }
    const validation = await couponDoc.validateForCart(
      {
        items: orderItems.map((i) => ({ product: i.productDoc, lineTotal: i.lineTotal })),
        subtotal,
      },
      user
    );
    discount = validation.discount;
    couponSnapshot = {
      code: couponDoc.code,
      discountType: couponDoc.discountType,
      discountValue: couponDoc.discountValue,
    };
  }

  const pricing = calculateTotals({ subtotal, discount });
  return { orderItems, pricing, couponDoc, couponSnapshot };
}

async function rollbackStock(deductedItems) {
  for (const entry of deductedItems) {
    if (entry.variantId) {
      await Variant.findByIdAndUpdate(entry.variantId, { $inc: { stock: entry.quantity } });
    } else {
      await Product.findByIdAndUpdate(entry.productId, { $inc: { stock: entry.quantity } });
    }
  }
}

exports.createRazorpayOrder = catchAsync(async (req, res, next) => {
  if (!isRazorpayConfigured()) {
    return next(
      new AppError('Razorpay is not configured on the server.', 503)
    );
  }

  let pricing;
  let receiptRef = `rcpt_${Date.now()}`;

  if (req.body.orderId) {
    const existingOrder = await Order.findById(req.body.orderId);
    if (!existingOrder) {
      return next(new AppError('Order not found', 404));
    }
    if (
      req.user &&
      existingOrder.user &&
      req.user.role !== 'admin' &&
      existingOrder.user.toString() !== req.user._id.toString()
    ) {
      return next(new AppError('Not authorized to pay for this order', 403));
    }
    if (existingOrder.payment?.status === 'paid') {
      return next(new AppError('This order is already paid', 400));
    }
    pricing = existingOrder.pricing;
    receiptRef = existingOrder.orderNumber;
  } else {
    const built = await buildValidatedItems(
      req.body.items,
      req.body.couponCode,
      req.user || null
    );
    pricing = built.pricing;
  }

  const amountPaise = Math.round(Number(pricing.total) * 100);
  if (amountPaise < 100) {
    return next(new AppError('Order total must be at least ₹1.00 to pay via Razorpay', 400));
  }

  const razorpay = getRazorpayClient();
  const rzpOrder = await razorpay.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: receiptRef,
    notes: {
      source: 'doris-pwa',
      userId: req.user ? req.user._id.toString() : 'guest',
      ...(req.body.orderId ? { orderId: String(req.body.orderId) } : {}),
    },
  });

  return res.status(200).json({
    success: true,
    data: {
      keyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      pricing,
    },
  });
});

exports.verifyRazorpayPayment = catchAsync(async (req, res, next) => {
  if (!isRazorpayConfigured()) {
    return next(new AppError('Razorpay is not configured on the server.', 503));
  }

  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    orderId,
    items,
    shippingAddress,
    couponCode,
  } = req.body;

  const isValid = verifyRazorpaySignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
  });

  if (!isValid) {
    return next(new AppError('Payment signature verification failed', 400));
  }

  // Idempotent return if this payment was already recorded
  const duplicateOrder = await Order.findOne({
    'payment.razorpayPaymentId': razorpay_payment_id,
  });
  if (duplicateOrder) {
    return res.status(200).json({
      success: true,
      data: { order: duplicateOrder },
    });
  }

  // Case 1: Paying an existing pending Order
  if (orderId) {
    const existingOrder = await Order.findById(orderId);
    if (!existingOrder) {
      return next(new AppError('Order not found', 404));
    }

    existingOrder.payment = {
      method: 'razorpay',
      status: 'paid',
      transactionId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      paidAt: new Date(),
    };

    if (existingOrder.status === 'pending') {
      existingOrder.status = 'confirmed';
      existingOrder.statusHistory.push({
        status: 'confirmed',
        note: `Razorpay payment verified (${razorpay_payment_id})`,
        changedBy: req.user ? req.user._id : null,
        at: new Date(),
      });
    }

    await existingOrder.save();
    return res.status(200).json({
      success: true,
      data: { order: existingOrder },
    });
  }

  // Case 2: Direct checkout (guest or logged-in user)
  if (!shippingAddress || !shippingAddress.fullName || !shippingAddress.line1 || !shippingAddress.phone) {
    return next(new AppError('Shipping address details are required', 400));
  }

  const { orderItems, pricing, couponDoc, couponSnapshot } = await buildValidatedItems(
    items,
    couponCode,
    req.user || null
  );

  const addrSnapshot = {
    fullName: String(shippingAddress.fullName).trim(),
    phone: String(shippingAddress.phone).trim(),
    line1: String(shippingAddress.line1).trim(),
    line2: String(shippingAddress.line2 || '').trim(),
    city: String(shippingAddress.city).trim(),
    state: String(shippingAddress.state || 'N/A').trim(),
    postalCode: String(shippingAddress.postalCode).trim(),
    country: String(shippingAddress.country || 'India').trim(),
    type: shippingAddress.type || 'home',
  };

  const useTransaction = isReplicaSet();
  const session = useTransaction ? await mongoose.startSession() : null;
  const deductedItems = [];

  try {
    if (session) session.startTransaction();

    for (const item of orderItems) {
      let updated = null;
      if (item.variant) {
        updated = await Variant.findOneAndUpdate(
          { _id: item.variant, isActive: true, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, session: session || undefined }
        );
      } else {
        updated = await Product.findOneAndUpdate(
          { _id: item.product, isActive: true, status: 'active', stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, session: session || undefined }
        );
      }

      if (!updated) {
        throw new AppError(`Insufficient stock for "${item.name}"`, 409);
      }

      deductedItems.push({
        productId: item.product,
        variantId: item.variant,
        quantity: item.quantity,
        balanceAfter: updated.stock,
      });
    }

    if (couponDoc) {
      await Coupon.findByIdAndUpdate(
        couponDoc._id,
        { $inc: { usedCount: 1 } },
        { session: session || undefined }
      );
    }

    const [order] = await Order.create(
      [
        {
          user: req.user ? req.user._id : null,
          guestEmail: shippingAddress.email
            ? String(shippingAddress.email).trim().toLowerCase()
            : undefined,
          items: orderItems.map(({ productDoc, ...rest }) => rest),
          shippingAddress: addrSnapshot,
          billingAddress: addrSnapshot,
          pricing,
          coupon: couponSnapshot,
          payment: {
            method: 'razorpay',
            status: 'paid',
            transactionId: razorpay_payment_id,
            razorpayOrderId: razorpay_order_id,
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            paidAt: new Date(),
          },
          status: 'confirmed',
          statusHistory: [
            {
              status: 'confirmed',
              note: `Order placed and paid via Razorpay (${razorpay_payment_id})`,
              changedBy: req.user ? req.user._id : null,
              at: new Date(),
            },
          ],
        },
      ],
      session ? { session } : undefined
    );

    for (const entry of deductedItems) {
      await Product.findByIdAndUpdate(
        entry.productId,
        { $inc: { soldCount: entry.quantity } },
        { session: session || undefined }
      );

      await InventoryLog.create(
        [
          {
            product: entry.productId,
            variant: entry.variantId,
            change: -entry.quantity,
            reason: 'order',
            reference: order._id,
            performedBy: req.user ? req.user._id : null,
            balanceAfter: entry.balanceAfter,
            note: `Order ${order.orderNumber} (Razorpay)`,
          },
        ],
        session ? { session } : undefined
      );
    }

    if (req.user) {
      await Cart.findOneAndUpdate(
        { user: req.user._id },
        { $set: { items: [], coupon: null } },
        { session: session || undefined }
      );
    }

    if (session) await session.commitTransaction();

    return res.status(201).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    if (session) {
      await session.abortTransaction();
    } else if (deductedItems.length > 0) {
      await rollbackStock(deductedItems);
    }
    throw err;
  } finally {
    if (session) session.endSession();
  }
});

exports.handleRazorpayWebhook = catchAsync(async (req, res, next) => {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return next(new AppError('Razorpay webhook secret is not configured.', 503));
  }

  const signature = req.get('x-razorpay-signature');
  const isValid = verifyRazorpayWebhookSignature({
    rawBody: req.rawBody || JSON.stringify(req.body || {}),
    signature,
  });

  if (!isValid) {
    return next(new AppError('Invalid Razorpay webhook signature', 400));
  }

  const event = req.body?.event;
  if (event === 'payment.captured' || event === 'order.paid') {
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;
    const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
    const rzpPaymentId = paymentEntity?.id;
    const notedOrderId = paymentEntity?.notes?.orderId || orderEntity?.notes?.orderId;

    const queryOr = [];
    if (rzpPaymentId) queryOr.push({ 'payment.razorpayPaymentId': rzpPaymentId });
    if (rzpOrderId) queryOr.push({ 'payment.razorpayOrderId': rzpOrderId });
    if (notedOrderId && mongoose.isValidObjectId(notedOrderId)) {
      queryOr.push({ _id: notedOrderId });
    }

    if (queryOr.length > 0) {
      const order = await Order.findOne({ $or: queryOr });
      if (order && order.payment?.status !== 'paid') {
        order.payment = {
          ...(order.payment?.toObject ? order.payment.toObject() : order.payment),
          method: 'razorpay',
          status: 'paid',
          transactionId: rzpPaymentId || order.payment?.transactionId,
          razorpayOrderId: rzpOrderId || order.payment?.razorpayOrderId,
          razorpayPaymentId: rzpPaymentId || order.payment?.razorpayPaymentId,
          paidAt: new Date(),
        };
        if (order.status === 'pending') {
          order.status = 'confirmed';
          order.statusHistory.push({
            status: 'confirmed',
            note: `Razorpay webhook confirmed (${rzpPaymentId || rzpOrderId})`,
            at: new Date(),
          });
        }
        await order.save();
      }
    }
  }

  return res.status(200).json({ success: true, received: true });
});
