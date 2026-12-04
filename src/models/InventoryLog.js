const mongoose = require('mongoose');

const inventoryLogSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product is required'],
      index: true,
    },
    variant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Variant',
      default: null,
      index: true,
    },
    change: {
      type: Number,
      required: [true, 'Stock change amount is required'],
    },
    reason: {
      type: String,
      enum: {
        values: ['order', 'cancel', 'return', 'manual', 'restock'],
        message: 'Reason must be order, cancel, return, manual, or restock',
      },
      required: [true, 'Reason is required'],
      index: true,
    },
    reference: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'PerformedBy user is required'],
    },
    balanceAfter: {
      type: Number,
      required: [true, 'Balance after change is required'],
      min: [0, 'Balance cannot be negative'],
    },
    note: {
      type: String,
      trim: true,
      maxlength: [300, 'Note cannot exceed 300 characters'],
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

inventoryLogSchema.index({ product: 1, createdAt: -1 });

module.exports = mongoose.model('InventoryLog', inventoryLogSchema);
