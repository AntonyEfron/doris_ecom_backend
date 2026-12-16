const mongoose = require('mongoose');
const Address = require('../models/Address');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Coupon = require('../models/Coupon');
const Order = require('../models/Order');
const InventoryLog = require('../models/InventoryLog');
const AppError = require('../utils/AppError');
const { isReplicaSet } = require('../config/db');
const { round2, getEffectivePrice, calculateTotals } = require('./pricingService');
const {
  issueTicketForDeliveredOrder,
  voidTicketsForOrder,
} = require('./giveawayService');

const VALID_TRANSITIONS = {
  pending: ['confirmed', 'processing', 'cancelled'],
  confirmed: ['processing', 'shipped', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

function snapshotAddress(addr) {
  return {
    fullName: addr.fullName,
    phone: addr.phone,
    line1: addr.line1,
    line2: addr.line2 || '',
    city: addr.city,
    state: addr.state,
    postalCode: addr.postalCode,
    country: addr.country,
    type: addr.type || 'home',
  };
}

async function rollbackDeductedStock(deductedItems) {
  for (const entry of deductedItems) {
    if (entry.variantId) {
      await Variant.findByIdAndUpdate(entry.variantId, {
        $inc: { stock: entry.quantity },
      });
    } else {
      await Product.findByIdAndUpdate(entry.productId, {
        $inc: { stock: entry.quantity },
      });
    }
  }
}

/**
 * Create an order from the user's cart.
 * Uses Mongoose transactions when connected to a replica set; otherwise uses
 * atomic conditional stock deductions with explicit rollback compensation.
 */
async function createOrderFromCart({
  user,
  shippingAddressId,
  billingAddressId,
  paymentMethod,
  couponCode,
  note,
}) {
  const shippingAddr = await Address.findOne({ _id: shippingAddressId, user: user._id });
  if (!shippingAddr) {
    throw new AppError('Shipping address not found', 404);
  }

  let billingAddr = shippingAddr;
  if (billingAddressId && billingAddressId.toString() !== shippingAddressId.toString()) {
    billingAddr = await Address.findOne({ _id: billingAddressId, user: user._id });
    if (!billingAddr) {
      throw new AppError('Billing address not found', 404);
    }
  }

  const cart = await Cart.findOne({ user: user._id })
    .populate('items.product')
    .populate('items.variant')
    .populate('coupon');

  if (!cart || cart.items.length === 0) {
    throw new AppError('Your cart is empty', 400);
  }

  const orderItems = [];
  let subtotal = 0;

  for (const cartItem of cart.items) {
    const product = cartItem.product;
    const variant = cartItem.variant;

    if (!product || !product.isActive || product.status !== 'active') {
      throw new AppError('One or more products in your cart are no longer available', 400);
    }

    if (product.hasVariants && !variant) {
      throw new AppError(`Please select a variant for '${product.name}'`, 400);
    }

    if (variant && !variant.isActive) {
      throw new AppError(`Selected variant for '${product.name}' is no longer available`, 400);
    }

    const unitPrice = getEffectivePrice(product, variant);
    const lineTotal = round2(unitPrice * cartItem.quantity);
    subtotal = round2(subtotal + lineTotal);

    const primaryImage =
      (variant && variant.images && variant.images[0] && variant.images[0].url) ||
      (product.images && (product.images.find((i) => i.isPrimary) || product.images[0])?.url) ||
      '';

    orderItems.push({
      product: product._id,
      variant: variant ? variant._id : null,
      name: product.name,
      sku: (variant && variant.sku) || product.sku || '',
      image: primaryImage,
      optionValues: variant ? variant.optionValues : [],
      price: unitPrice,
      quantity: cartItem.quantity,
      lineTotal,
      productDoc: product,
    });
  }

  let couponDoc = cart.coupon || null;
  if (couponCode) {
    couponDoc = await Coupon.findOne({ code: String(couponCode).trim().toUpperCase() });
    if (!couponDoc) {
      throw new AppError('Coupon code not found', 404);
    }
  }

  let discount = 0;
  let couponSnapshot = undefined;
  if (couponDoc) {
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

  const useTransaction = isReplicaSet();
  const session = useTransaction ? await mongoose.startSession() : null;
  const deductedItems = [];

  try {
    if (session) {
      session.startTransaction();
    }

    // Atomically deduct stock for each item
    const unavailable = [];
    for (const item of orderItems) {
      let updated = null;
      if (item.variant) {
        updated = await Variant.findOneAndUpdate(
          {
            _id: item.variant,
            isActive: true,
            stock: { $gte: item.quantity },
          },
          { $inc: { stock: -item.quantity } },
          { new: true, session: session || undefined }
        );
      } else {
        updated = await Product.findOneAndUpdate(
          {
            _id: item.product,
            isActive: true,
            status: 'active',
            stock: { $gte: item.quantity },
          },
          { $inc: { stock: -item.quantity } },
          { new: true, session: session || undefined }
        );
      }

      if (!updated) {
        unavailable.push({
          product: item.name,
          sku: item.sku,
          requested: item.quantity,
        });
      } else {
        deductedItems.push({
          productId: item.product,
          variantId: item.variant,
          quantity: item.quantity,
          balanceAfter: updated.stock,
        });
      }
    }

    if (unavailable.length > 0) {
      const names = unavailable.map((u) => `${u.product} (requested ${u.requested})`).join(', ');
      throw new AppError(
        `Insufficient stock for: ${names}`,
        409,
        unavailable.map((u) => ({
          field: u.sku || u.product,
          message: `Requested quantity (${u.requested}) is unavailable`,
        }))
      );
    }

    // Increment coupon usage atomically only after stock is secured
    if (couponDoc) {
      const couponFilter = { _id: couponDoc._id, isActive: true };
      if (couponDoc.usageLimit !== null && couponDoc.usageLimit !== undefined) {
        couponFilter.usedCount = { $lt: couponDoc.usageLimit };
      }
      const updatedCoupon = await Coupon.findOneAndUpdate(
        couponFilter,
        { $inc: { usedCount: 1 } },
        { new: true, session: session || undefined }
      );
      if (!updatedCoupon) {
        throw new AppError('Coupon usage limit was reached during checkout', 409);
      }
    }

    const orderPayload = {
      user: user._id,
      items: orderItems.map(({ productDoc, ...rest }) => rest),
      shippingAddress: snapshotAddress(shippingAddr),
      billingAddress: snapshotAddress(billingAddr),
      pricing,
      coupon: couponSnapshot,
      payment: {
        method: paymentMethod,
        status: 'pending',
      },
      status: 'pending',
      statusHistory: [
        {
          status: 'pending',
          note: note || 'Order placed',
          changedBy: user._id,
          at: new Date(),
        },
      ],
    };

    const [order] = await Order.create([orderPayload], session ? { session } : undefined);

    // Update soldCount and write InventoryLog entries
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
            performedBy: user._id,
            balanceAfter: entry.balanceAfter,
            note: `Order ${order.orderNumber}`,
          },
        ],
        session ? { session } : undefined
      );
    }

    // Clear cart
    cart.items = [];
    cart.coupon = null;
    await cart.save(session ? { session } : undefined);

    if (session) {
      await session.commitTransaction();
    }

    return order;
  } catch (err) {
    if (session) {
      await session.abortTransaction();
    } else if (deductedItems.length > 0) {
      await rollbackDeductedStock(deductedItems);
    }
    throw err;
  } finally {
    if (session) {
      session.endSession();
    }
  }
}

/**
 * Restore stock and log InventoryLog entries when an order is cancelled or returned.
 */
async function restoreOrderStock(order, reason, performedBy) {
  for (const item of order.items) {
    let updated = null;
    if (item.variant) {
      updated = await Variant.findByIdAndUpdate(
        item.variant,
        { $inc: { stock: item.quantity } },
        { new: true }
      );
    } else {
      updated = await Product.findByIdAndUpdate(
        item.product,
        { $inc: { stock: item.quantity } },
        { new: true }
      );
    }

    await Product.findByIdAndUpdate(item.product, [
      {
        $set: {
          soldCount: {
            $max: [0, { $subtract: ['$soldCount', item.quantity] }],
          },
        },
      },
    ]);

    if (updated) {
      await InventoryLog.create({
        product: item.product,
        variant: item.variant || null,
        change: item.quantity,
        reason,
        reference: order._id,
        performedBy,
        balanceAfter: updated.stock,
        note: `${reason === 'cancel' ? 'Cancelled' : 'Returned'} order ${order.orderNumber}`,
      });
    }
  }
}

/**
 * Transition an order's status, enforcing the allowed state machine.
 */
async function transitionOrderStatus({ order, newStatus, note, changedBy, cancelReason }) {
  const allowedNext = VALID_TRANSITIONS[order.status] || [];
  if (!allowedNext.includes(newStatus)) {
    throw new AppError(
      `Invalid status transition from '${order.status}' to '${newStatus}'. Allowed: ${
        allowedNext.length ? allowedNext.join(', ') : 'none'
      }`,
      400
    );
  }

  if (newStatus === 'cancelled') {
    await restoreOrderStock(order, 'cancel', changedBy);
    order.cancelledAt = new Date();
    if (cancelReason) order.cancelReason = cancelReason;
  } else if (newStatus === 'returned') {
    await restoreOrderStock(order, 'return', changedBy);
  } else if (newStatus === 'delivered') {
    order.deliveredAt = new Date();
  }

  order.status = newStatus;
  order.statusHistory.push({
    status: newStatus,
    note: note || cancelReason || `Status changed to ${newStatus}`,
    changedBy,
    at: new Date(),
  });

  await order.save();

  if (newStatus === 'delivered') {
    await issueTicketForDeliveredOrder(order);
  } else if (newStatus === 'cancelled' || newStatus === 'returned') {
    await voidTicketsForOrder(
      order._id,
      cancelReason || `Order ${newStatus}`
    );
  }

  return order;
}

async function hydrateGuestItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Order must contain at least one item', 400);
  }

  const orderItems = [];
  let subtotal = 0;

  for (const entry of items) {
    const qty = Math.max(1, Number(entry.quantity || 1));
    const product = await Product.findById(entry.productId);
    if (!product || !product.isActive || product.status !== 'active') {
      throw new AppError('One or more products in your bag are no longer available', 400);
    }

    let variant = null;
    if (product.hasVariants) {
      if (!entry.variantId) {
        throw new AppError(`Please select a variant for '${product.name}'`, 400);
      }
      variant = await Variant.findOne({
        _id: entry.variantId,
        product: product._id,
        isActive: true,
      });
      if (!variant) {
        throw new AppError(`Selected variant for '${product.name}' is no longer available`, 400);
      }
    }

    const unitPrice = getEffectivePrice(product, variant);
    const lineTotal = round2(unitPrice * qty);
    subtotal = round2(subtotal + lineTotal);

    const primaryImage =
      (variant && variant.images && variant.images[0] && variant.images[0].url) ||
      (product.images && (product.images.find((i) => i.isPrimary) || product.images[0])?.url) ||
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

  return { orderItems, subtotal };
}

async function previewGuestOrder({ items, couponCode }) {
  const { orderItems, subtotal } = await hydrateGuestItems(items);
  let discount = 0;
  let appliedCoupon = null;

  if (couponCode) {
    const couponDoc = await Coupon.findOne({ code: String(couponCode).trim().toUpperCase() });
    if (!couponDoc) {
      throw new AppError('Coupon code not found', 404);
    }
    const validation = await couponDoc.validateForCart(
      {
        items: orderItems.map((i) => ({ product: i.productDoc, lineTotal: i.lineTotal })),
        subtotal,
      },
      null
    );
    discount = validation.discount;
    appliedCoupon = {
      code: couponDoc.code,
      discountType: couponDoc.discountType,
      discountValue: couponDoc.discountValue,
    };
  }

  const pricing = calculateTotals({ subtotal, discount });
  return { pricing, coupon: appliedCoupon };
}

async function createGuestOrder({
  items,
  shippingAddress,
  email,
  paymentMethod,
  couponCode,
  note,
}) {
  const { orderItems, subtotal } = await hydrateGuestItems(items);

  let couponDoc = null;
  let discount = 0;
  let couponSnapshot = undefined;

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
      null
    );
    discount = validation.discount;
    couponSnapshot = {
      code: couponDoc.code,
      discountType: couponDoc.discountType,
      discountValue: couponDoc.discountValue,
    };
  }

  const pricing = calculateTotals({ subtotal, discount });
  const addrSnap = snapshotAddress(shippingAddress);

  const useTransaction = isReplicaSet();
  const session = useTransaction ? await mongoose.startSession() : null;
  const deductedItems = [];

  try {
    if (session) session.startTransaction();

    const unavailable = [];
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
        unavailable.push({
          product: item.name,
          sku: item.sku,
          requested: item.quantity,
        });
      } else {
        deductedItems.push({
          productId: item.product,
          variantId: item.variant,
          quantity: item.quantity,
          balanceAfter: updated.stock,
        });
      }
    }

    if (unavailable.length > 0) {
      const names = unavailable.map((u) => `${u.product} (requested ${u.requested})`).join(', ');
      throw new AppError(`Insufficient stock for: ${names}`, 409);
    }

    if (couponDoc) {
      const couponFilter = { _id: couponDoc._id, isActive: true };
      if (couponDoc.usageLimit !== null && couponDoc.usageLimit !== undefined) {
        couponFilter.usedCount = { $lt: couponDoc.usageLimit };
      }
      const updatedCoupon = await Coupon.findOneAndUpdate(
        couponFilter,
        { $inc: { usedCount: 1 } },
        { new: true, session: session || undefined }
      );
      if (!updatedCoupon) {
        throw new AppError('Coupon usage limit was reached during checkout', 409);
      }
    }

    const orderPayload = {
      user: null,
      guestEmail: email ? String(email).trim().toLowerCase() : undefined,
      items: orderItems.map(({ productDoc, ...rest }) => rest),
      shippingAddress: addrSnap,
      billingAddress: addrSnap,
      pricing,
      coupon: couponSnapshot,
      payment: {
        method: paymentMethod,
        status: 'pending',
      },
      status: 'pending',
      statusHistory: [
        {
          status: 'pending',
          note: note || 'Guest order placed',
          at: new Date(),
        },
      ],
    };

    const [order] = await Order.create([orderPayload], session ? { session } : undefined);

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
            balanceAfter: entry.balanceAfter,
            note: `Guest order ${order.orderNumber}`,
          },
        ],
        session ? { session } : undefined
      );
    }

    if (session) await session.commitTransaction();
    return order;
  } catch (err) {
    if (session) await session.abortTransaction();
    else if (deductedItems.length > 0) await rollbackDeductedStock(deductedItems);
    throw err;
  } finally {
    if (session) session.endSession();
  }
}

module.exports = {
  VALID_TRANSITIONS,
  createOrderFromCart,
  createGuestOrder,
  previewGuestOrder,
  transitionOrderStatus,
};
