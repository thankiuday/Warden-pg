import fs from "fs/promises";
import path from "path";
import { decryptBackupFile, runMongorestoreArchive } from "../src/lib/backup.js";
import { getEnv } from "../src/lib/env.js";

async function main() {
  const encPath = process.argv[2];
  const shouldDrop = process.argv.includes("--drop");
  const verifyOnly = process.argv.includes("--verify-only");

  if (!encPath) {
    console.error("Usage: node scripts/restore-backup.js <path-to-backup.gz.enc> [--verify-only] [--drop]");
    process.exit(1);
  }

  const env = getEnv();
  const absEnc = path.resolve(encPath);
  const decryptedPath = `${absEnc}.decrypted.gz`;

  try {
    console.log(`[RESTORE] Decrypting & verifying auth tag for ${absEnc}...`);
    await decryptBackupFile(absEnc, decryptedPath);
    const stat = await fs.stat(decryptedPath);
    console.log(`[RESTORE] Decryption verified (${stat.size} bytes).`);

    if (verifyOnly) {
      console.log("[RESTORE] --verify-only specified. Skipping mongorestore.");
      return;
    }

    console.log(`[RESTORE] Running mongorestore into ${env.mongoUri} (drop=${shouldDrop})...`);
    await runMongorestoreArchive({
      mongoUri: env.mongoUri,
      archivePath: decryptedPath,
      drop: shouldDrop,
    });
    console.log("[RESTORE] Database restore completed successfully.");
  } finally {
    await fs.unlink(decryptedPath).catch(() => {});
  }
}

main().catch((err) => {
  console.error("[RESTORE_FAILED]", err?.message || err);
  process.exit(1);
});
