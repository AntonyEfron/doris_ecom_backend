require('dotenv').config();

const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Address = require('../models/Address');
const Category = require('../models/Category');
const Brand = require('../models/Brand');
const Banner = require('../models/Banner');
const Product = require('../models/Product');
const Variant = require('../models/Variant');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Coupon = require('../models/Coupon');
const InventoryLog = require('../models/InventoryLog');
const GiveawayCampaign = require('../models/GiveawayCampaign');
const GiveawayTicket = require('../models/GiveawayTicket');
const { ensureGiveawayTicketIndexes } = require('../services/giveawayService');

const MODELS = [
  User,
  Address,
  Category,
  Brand,
  Banner,
  Product,
  Variant,
  Cart,
  Wishlist,
  Order,
  Review,
  Coupon,
  InventoryLog,
  GiveawayCampaign,
  GiveawayTicket,
];

async function run() {
  await connectDB();
  await ensureGiveawayTicketIndexes();
  for (const Model of MODELS) {
    await Model.createIndexes();
  }
  console.info(`[INDEXES] Verified indexes for ${MODELS.length} collections.`);
}

run()
  .catch((err) => {
    console.error('[INDEXES ERROR]', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
