import { connectDB } from "../../src/lib/db.js";
import { processOutboxBatch } from "../../src/lib/mailer.js";

export async function runOutboxProcessor({ limit = 25, sendFn } = {}) {
  await connectDB();
  return processOutboxBatch({ limit, sendFn });
}
