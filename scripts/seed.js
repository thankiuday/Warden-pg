import { connectDB } from "../src/lib/db.js";
import { hashSecret } from "../src/lib/auth.js";
import { getOrCreatePgSettings } from "../src/lib/services/settingsService.js";
import { User } from "../src/models/index.js";

async function seed() {
  const name = process.env.SEED_OWNER_NAME || "PG Property Owner";
  const phone = process.env.SEED_OWNER_PHONE;
  const email = process.env.SEED_OWNER_EMAIL || "";
  const pin = process.env.SEED_OWNER_PIN;

  if (!phone || !/^[6-9]\d{9}$/.test(phone)) {
    throw new Error("SEED_OWNER_PHONE must be set to a valid 10-digit Indian mobile number.");
  }
  if (!pin || !/^\d{4}$/.test(pin)) {
    throw new Error("SEED_OWNER_PIN must be set to a 4-digit PIN.");
  }

  await connectDB();
  await getOrCreatePgSettings();

  const existing = await User.findOne({ phone });
  if (existing) {
    console.log(`[SEED] Owner with mobile ${phone} already exists (${existing.role}).`);
    process.exit(0);
  }

  const owner = await User.create({
    name,
    phone,
    email,
    pinHash: hashSecret(pin),
    role: "OWNER",
    status: "ACTIVE",
  });

  console.log(`[SEED] Created initial OWNER account: ${owner.name} (${owner.phone})`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("[SEED_ERROR]", err?.message || err);
  process.exit(1);
});
