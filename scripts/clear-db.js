import mongoose from "mongoose";
import { connectDB } from "../src/lib/db.js";

function parseArgs(argv) {
  const flags = {
    confirm: false,
    allowProduction: false,
    expectedDb: "",
  };

  for (const arg of argv) {
    if (arg === "--confirm") flags.confirm = true;
    else if (arg === "--allow-production") flags.allowProduction = true;
    else if (arg.startsWith("--db=")) flags.expectedDb = arg.slice(5).trim();
    else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  return flags;
}

function getSafeTargetInfo(uri) {
  try {
    const parsed = new URL(uri);
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    return "(hidden host)";
  }
}

async function run() {
  const flags = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pg_manager";

  if (flags.confirm && process.env.NODE_ENV === "production" && !flags.allowProduction) {
    throw new Error(
      "Refusing to wipe database when NODE_ENV=production. Pass --allow-production only if you are completely certain."
    );
  }

  await connectDB(uri);
  const db = mongoose.connection.db;
  const dbName = db.databaseName;

  console.log(`[CLEAR_DB] Target host: ${getSafeTargetInfo(uri)}`);
  console.log(`[CLEAR_DB] Database: ${dbName}`);
  console.log(
    `[CLEAR_DB] Mode: ${flags.confirm ? "DELETE (IRREVERSIBLE)" : "DRY RUN (no data will be deleted)"}`
  );
  console.log("[CLEAR_DB] Keeping: exactly 1 OWNER account (everything else will be deleted)");

  const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith("system."))
    .sort();

  if (collections.length === 0) {
    console.log("[CLEAR_DB] No collections found.");
    return;
  }

  if (!collections.includes("users")) {
    throw new Error("No users collection found. Aborting so you are not locked out.");
  }

  const usersCol = db.collection("users");
  const keptOwner =
    (await usersCol.findOne(
      { role: "OWNER", isDeleted: { $ne: true }, status: "ACTIVE" },
      { sort: { createdAt: 1, _id: 1 }, projection: { _id: 1, name: 1, phone: 1 } }
    )) ||
    (await usersCol.findOne(
      { role: "OWNER", isDeleted: { $ne: true } },
      { sort: { createdAt: 1, _id: 1 }, projection: { _id: 1, name: 1, phone: 1 } }
    )) ||
    (await usersCol.findOne(
      { role: "OWNER" },
      { sort: { createdAt: 1, _id: 1 }, projection: { _id: 1, name: 1, phone: 1 } }
    ));

  if (!keptOwner) {
    throw new Error(
      "No OWNER account found in users collection. Aborting so you are not locked out."
    );
  }

  const maskedPhone = keptOwner.phone
    ? `******${String(keptOwner.phone).slice(-4)}`
    : "(no phone)";
  console.log(`[CLEAR_DB] Keeping 1 OWNER: ${keptOwner.name || "Owner"} (${maskedPhone})`);

  const summary = [];
  for (const name of collections) {
    const col = db.collection(name);
    const total = await col.countDocuments();
    const toDelete =
      name === "users"
        ? await col.countDocuments({ _id: { $ne: keptOwner._id } })
        : total;

    summary.push({ name, total, toDelete });
  }

  console.log("\nCollection summary:");
  for (const row of summary) {
    const action = row.toDelete === 0 ? "KEEP" : `DELETE ${row.toDelete}`;
    console.log(`  - ${row.name}: ${row.total} doc(s) -> ${action}`);
  }

  if (!flags.confirm) {
    console.log("\n[CLEAR_DB] Dry run complete. Nothing was deleted.");
    console.log(
      `[CLEAR_DB] To permanently delete everything except this 1 OWNER, re-run with:\n  --confirm --db=${dbName}`
    );
    return;
  }

  if (flags.expectedDb !== dbName) {
    throw new Error(
      `Database name mismatch. Expected "${dbName}". Re-run with --confirm --db=${dbName}`
    );
  }

  console.log("\n[CLEAR_DB] Deleting documents...");
  let totalDeleted = 0;

  for (const row of summary) {
    if (row.toDelete === 0) continue;
    const col = db.collection(row.name);
    let result;

    if (row.name === "users") {
      result = await col.deleteMany({ _id: { $ne: keptOwner._id } });
    } else {
      result = await col.deleteMany({});
    }

    totalDeleted += result.deletedCount || 0;
    console.log(`  ✓ ${row.name}: deleted ${result.deletedCount} doc(s)`);
  }

  console.log(
    `\n[CLEAR_DB] Done. Deleted ${totalDeleted} document(s) from "${dbName}". Only 1 OWNER login was kept (indexes preserved).`
  );
}

run()
  .catch((err) => {
    console.error("[CLEAR_DB_ERROR]", err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
