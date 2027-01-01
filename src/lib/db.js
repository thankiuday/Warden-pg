import mongoose from "mongoose";
import { getEnv } from "./env.js";

const globalForMongoose = globalThis;

if (!globalForMongoose.__wardenPgMongoose) {
  globalForMongoose.__wardenPgMongoose = { conn: null, promise: null, uri: null };
}

/**
 * Connect to local MongoDB (`mongodb://127.0.0.1:27017/pg_manager` by default)
 * with connection pooling and hot-reload caching for Next.js + worker processes.
 */
export async function connectDB(overrideUri) {
  const cache = globalForMongoose.__wardenPgMongoose;
  const targetUri = overrideUri || getEnv().mongoUri;

  if (cache.conn && cache.uri === targetUri && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (cache.uri && cache.uri !== targetUri && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    cache.conn = null;
    cache.promise = null;
  }

  if (!cache.promise) {
    cache.uri = targetUri;
    mongoose.set("strictQuery", true);
    const isServerless = process.env.VERCEL === "1";
    cache.promise = mongoose
      .connect(targetUri, {
        maxPoolSize: isServerless ? 5 : 20,
        minPoolSize: isServerless ? 0 : 2,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 30000,
        autoIndex: true,
      })
      .then((m) => m)
      .catch((err) => {
        cache.promise = null;
        throw err;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}

/**
 * Returns true if connected MongoDB deployment supports multi-document transactions (replica set / mongos).
 * Standalone local mongod on a single VPS does not support multi-doc transactions unless configured as single-node RS,
 * so services use transactions when available and fall back cleanly to atomic conditional operations.
 */
export async function supportsTransactions() {
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    return Boolean(info.setName || info.msg === "isdbgrid");
  } catch {
    return false;
  }
}

/**
 * Execute a callback inside a MongoDB transaction if supported, else run directly.
 */
export async function withOptionalTransaction(fn) {
  const canTx = await supportsTransactions();
  if (!canTx) {
    return fn(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
