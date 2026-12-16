require('dotenv').config();

const app = require('./app');
const { connectDB, disconnectDB, isReplicaSet } = require('./config/db');
const { isRazorpayConfigured } = require('./config/razorpay');
const { isCloudinaryConfigured } = require('./config/cloudinary');

function validateProductionEnvironment() {
  if (process.env.NODE_ENV !== 'production') return;

  const jwtSecret = process.env.JWT_SECRET || '';
  if (
    !jwtSecret ||
    jwtSecret.length < 32 ||
    jwtSecret.includes('replace_with') ||
    jwtSecret.includes('change_in_prod')
  ) {
    throw new Error(
      'Unsafe JWT_SECRET for production. Set a unique random secret of at least 32 characters.'
    );
  }

  if (!process.env.CLIENT_URL || process.env.CLIENT_URL.includes('localhost')) {
    console.warn(
      '[STARTUP WARNING] CLIENT_URL is missing or includes localhost in production.'
    );
  }

  if (!isRazorpayConfigured()) {
    console.warn('[STARTUP WARNING] Razorpay keys are not configured; online payments will return 503.');
  }

  if (!isCloudinaryConfigured()) {
    console.warn('[STARTUP WARNING] Cloudinary keys are not configured; image uploads will return 503.');
  }
}

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION] Shutting down...', err);
  process.exit(1);
});

const PORT = Number(process.env.PORT) || 5000;
let server;

async function start() {
  try {
    validateProductionEnvironment();
    await connectDB();
    console.info(
      `[DB] Connected to MongoDB (replicaSet: ${isReplicaSet() ? 'yes' : 'no'})`
    );

    server = app.listen(PORT, () => {
      console.info(
        `[SERVER] Ecommerce API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`
      );
    });
  } catch (err) {
    console.error('[STARTUP ERROR]', err);
    process.exit(1);
  }
}

process.on('unhandledRejection', (err) => {
  console.error('[UNHANDLED REJECTION] Shutting down...', err);
  if (server) {
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(1);
    });
  } else {
    process.exit(1);
  }
});

async function shutdown(signal) {
  console.info(`[${signal}] Gracefully shutting down...`);
  if (server) {
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(0);
    });
  } else {
    await disconnectDB().catch(() => {});
    process.exit(0);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
