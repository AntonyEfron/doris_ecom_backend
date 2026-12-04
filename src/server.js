require('dotenv').config();

const app = require('./app');
const { connectDB, disconnectDB, isReplicaSet } = require('./config/db');

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION] Shutting down...', err);
  process.exit(1);
});

const PORT = Number(process.env.PORT) || 5000;
let server;

async function start() {
  try {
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
