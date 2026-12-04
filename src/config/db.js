const mongoose = require('mongoose');

let replicaSetSupported = false;

/**
 * Connect to MongoDB and detect whether the deployment supports transactions
 * (i.e. running as a replica set or mongos).
 */
async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) {
    throw new Error('MONGO_URI environment variable is not defined');
  }

  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    autoIndex: process.env.NODE_ENV !== 'production',
  });

  try {
    const admin = conn.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    replicaSetSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    replicaSetSupported = false;
  }

  return conn;
}

/**
 * Disconnect cleanly from MongoDB.
 */
async function disconnectDB() {
  await mongoose.connection.close();
}

/**
 * Returns true if the active MongoDB connection is a replica set or sharded cluster.
 */
function isReplicaSet() {
  return replicaSetSupported;
}

module.exports = {
  connectDB,
  disconnectDB,
  isReplicaSet,
};
