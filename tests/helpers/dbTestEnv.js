import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDB } from "@/lib/db.js";
import * as models from "@/models/index.js";

let mongod = null;

export async function setupTestDb() {
  if (!mongod) {
    mongod = await MongoMemoryServer.create();
  }
  const uri = mongod.getUri("warden_pg_test");
  process.env.MONGODB_URI = uri;
  await connectDB(uri);
  await Promise.all(Object.values(models).map((m) => (m?.syncIndexes ? m.syncIndexes() : null)));
}

export async function clearTestDb() {
  if (mongoose.connection.readyState !== 1) return;
  const cols = await mongoose.connection.db.collections();
  await Promise.all(cols.map((c) => c.deleteMany({})));
}

export async function teardownTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
}
