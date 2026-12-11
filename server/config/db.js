const mongoose = require('mongoose');

const LOCAL_FALLBACK_URI = 'mongodb://127.0.0.1:27017/codeaudit';

let connectPromise = null;
let settled = false;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    settled = true;
    return true;
  }
  if (connectPromise && !settled) {
    return connectPromise;
  }

  settled = false;
  connectPromise = (async () => {
    const primaryUri = process.env.MONGODB_URI || process.env.MONGO_URI || LOCAL_FALLBACK_URI;
    try {
      const conn = await mongoose.connect(primaryUri, { serverSelectionTimeoutMS: 5000 });
      const dbName = conn.connection.name || 'codeaudit';
      const host = conn.connection.host || 'Atlas Cluster';
      console.log(`[MongoDB] Connected to database: ${dbName} (${host})`);
      return true;
    } catch (err) {
      console.error(`[MongoDB] Error connecting to primary URI: ${err.message}`);
      if (primaryUri !== LOCAL_FALLBACK_URI) {
        try {
          const fallbackConn = await mongoose.connect(LOCAL_FALLBACK_URI, { serverSelectionTimeoutMS: 5000 });
          console.warn(`[MongoDB] Fell back to local database: ${fallbackConn.connection.name} (${fallbackConn.connection.host})`);
          return true;
        } catch (fallbackErr) {
          console.error(`[MongoDB] Local fallback error: ${fallbackErr.message}`);
        }
      }
      console.warn('[MongoDB] Running with in-memory fallback store (no active database connection).');
      return false;
    } finally {
      settled = true;
    }
  })();

  return connectPromise;
};

connectDB.isConnected = () => mongoose.connection.readyState === 1;

connectDB.waitForSettlement = async () => {
  if (mongoose.connection.readyState === 1) return true;
  if (connectPromise && !settled) {
    await connectPromise;
  }
  return mongoose.connection.readyState === 1;
};

module.exports = connectDB;
