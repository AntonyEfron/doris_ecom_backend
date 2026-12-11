const mongoose = require('mongoose');

const milestoneSchema = new mongoose.Schema(
  {
    targetCount: {
      type: Number,
      required: [true, 'Milestone target count is required'],
      min: [1, 'Milestone target count must be at least 1'],
    },
    title: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    prizeName: {
      type: String,
      required: [true, 'Prize name is required'],
      trim: true,
      maxlength: 160,
    },
    status: {
      type: String,
      enum: ['pending', 'reached', 'drawn'],
      default: 'pending',
    },
    reachedAt: { type: Date, default: null },
    drawnAt: { type: Date, default: null },
    winnerTicket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GiveawayTicket',
      default: null,
    },
    winnerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: true }
);

const giveawayCampaignSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Campaign title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    minOrderAmount: {
      type: Number,
      required: [true, 'Minimum order amount is required'],
      min: [0, 'Minimum order amount cannot be negative'],
      default: 500,
    },
    milestones: {
      type: [milestoneSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one milestone is required',
      },
    },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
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

giveawayCampaignSchema.pre('save', function sortMilestones(next) {
  if (Array.isArray(this.milestones)) {
    this.milestones.sort((a, b) => a.targetCount - b.targetCount);
  }
  next();
});

module.exports = mongoose.model('GiveawayCampaign', giveawayCampaignSchema);
