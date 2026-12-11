const mongoose = require('mongoose');

const LOCAL_FALLBACK_URI = 'mongodb://127.0.0.1:27017/codeaudit';

const connectDB = async () => {
  const primaryUri = process.env.MONGODB_URI || process.env.MONGO_URI || LOCAL_FALLBACK_URI;
  try {
    const conn = await mongoose.connect(primaryUri, { serverSelectionTimeoutMS: 5000 });
    const dbName = conn.connection.name || 'codeaudit';
    const host = conn.connection.host || 'Atlas Cluster';
    console.log(`[MongoDB] Connected to database: ${dbName} (${host})`);
  } catch (err) {
    console.error(`[MongoDB] Error connecting to primary URI: ${err.message}`);
    if (primaryUri !== LOCAL_FALLBACK_URI) {
      try {
        const fallbackConn = await mongoose.connect(LOCAL_FALLBACK_URI, { serverSelectionTimeoutMS: 5000 });
        console.warn(`[MongoDB] Fell back to local database: ${fallbackConn.connection.name} (${fallbackConn.connection.host})`);
      } catch (fallbackErr) {
        console.error(`[MongoDB] Local fallback error: ${fallbackErr.message}`);
      }
    }
  }
};

module.exports = connectDB;
