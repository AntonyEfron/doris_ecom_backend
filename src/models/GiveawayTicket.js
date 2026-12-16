const crypto = require('crypto');
const mongoose = require('mongoose');

const giveawayTicketSchema = new mongoose.Schema(
  {
    campaign: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GiveawayCampaign',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    customerName: {
      type: String,
      trim: true,
      default: '',
    },
    customerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    customerPhone: {
      type: String,
      trim: true,
      default: '',
    },
    source: {
      type: String,
      enum: ['online', 'in_store'],
      default: 'online',
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    orderNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    billNumber: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },
    orderTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    ticketCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['active', 'voided'],
      default: 'active',
      index: true,
    },
    issuedAt: {
      type: Date,
      default: Date.now,
    },
    voidedAt: {
      type: Date,
      default: null,
    },
    voidReason: {
      type: String,
      trim: true,
      default: '',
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

// Guarantee at most 1 ticket per online order per campaign, and 1 per unique POS bill number
giveawayTicketSchema.index(
  { campaign: 1, order: 1 },
  { unique: true, partialFilterExpression: { order: { $type: 'objectId' } } }
);
giveawayTicketSchema.index(
  { campaign: 1, billNumber: 1 },
  { unique: true, partialFilterExpression: { billNumber: { $type: 'string' } } }
);
giveawayTicketSchema.index({ campaign: 1, status: 1 });
giveawayTicketSchema.index({ campaign: 1, source: 1, createdAt: -1 });
giveawayTicketSchema.index({ customerPhone: 1, status: 1 });

giveawayTicketSchema.pre('validate', function generateTicketCode(next) {
  if (!this.ticketCode) {
    const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
    this.ticketCode = `DRS-${rand}`;
  }
  next();
});

module.exports = mongoose.model('GiveawayTicket', giveawayTicketSchema);
