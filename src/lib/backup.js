import crypto from "crypto";
import fs from "fs/promises";
import { createReadStream, createWriteStream } from "fs";
import path from "path";
import { spawn } from "child_process";
import { pipeline } from "stream/promises";
import { getEnv } from "./env.js";

/**
 * Encrypt a compressed backup archive (.gz) using AES-256-GCM.
 * Output binary format: [12-byte IV][encrypted payload][16-byte GCM Auth Tag]
 */
export async function encryptBackupFile(inputPath, outputPath, keyHexOverride = null) {
  const keyHex = keyHexOverride || getEnv().backupEncryptionKey;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("BACKUP_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }

  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const hash = crypto.createHash("sha256");

  const outStream = createWriteStream(outputPath);
  outStream.write(iv);

  const inStream = createReadStream(inputPath);

  await new Promise((resolve, reject) => {
    inStream.on("error", reject);
    cipher.on("error", reject);
    outStream.on("error", reject);

    inStream.on("data", (chunk) => {
      const encChunk = cipher.update(chunk);
      if (encChunk.length > 0) {
        hash.update(encChunk);
        outStream.write(encChunk);
      }
    });

    inStream.on("end", () => {
      try {
        const finalChunk = cipher.final();
        if (finalChunk.length > 0) {
          hash.update(finalChunk);
          outStream.write(finalChunk);
        }
        const tag = cipher.getAuthTag();
        outStream.write(tag);
        outStream.end(resolve);
      } catch (err) {
        reject(err);
      }
    });
  });

  const stat = await fs.stat(outputPath);
  return {
    outputPath,
    sizeBytes: stat.size,
    sha256: hash.digest("hex"),
  };
}

/**
 * Decrypt an AES-256-GCM encrypted backup file and verify authentication tag.
 */
export async function decryptBackupFile(encPath, outputPath, keyHexOverride = null) {
  const keyHex = keyHexOverride || getEnv().backupEncryptionKey;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("BACKUP_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }

  const stat = await fs.stat(encPath);
  if (stat.size < 29) {
    throw new Error("Corrupted backup file: size is smaller than encryption header/tag.");
  }

  const fh = await fs.open(encPath, "r");
  try {
    const iv = Buffer.alloc(12);
    await fh.read(iv, 0, 12, 0);

    const tag = Buffer.alloc(16);
    await fh.read(tag, 0, 16, stat.size - 16);

    const key = Buffer.from(keyHex, "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);

    const cipherStart = 12;
    const cipherEnd = stat.size - 17; // inclusive end offset

    const readStream = createReadStream(encPath, { start: cipherStart, end: cipherEnd });
    const writeStream = createWriteStream(outputPath);
    await pipeline(readStream, decipher, writeStream);

    return { outputPath };
  } finally {
    await fh.close();
  }
}

/**
 * Run mongodump to produce a gzipped MongoDB archive.
 */
export async function runMongodumpArchive({ mongoUri, archivePath }) {
  await fs.mkdir(path.dirname(archivePath), { recursive: true });

  return new Promise((resolve, reject) => {
    const proc = spawn(
      "mongodump",
      [`--uri=${mongoUri}`, `--archive=${archivePath}`, "--gzip"],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    let stderr = "";
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to execute mongodump: ${err.message}`));
    });

    proc.on("close", async (code) => {
      if (code !== 0) {
        return reject(new Error(`mongodump exited with code ${code}: ${stderr.slice(0, 400)}`));
      }
      try {
        const stat = await fs.stat(archivePath);
        if (!stat.size) {
          return reject(new Error("mongodump produced an empty archive."));
        }
        resolve({ archivePath, sizeBytes: stat.size });
      } catch (err) {
        reject(err);
      }
    });
  });
}

/**
 * Run mongorestore against a decrypted gzipped MongoDB archive.
 */
export async function runMongorestoreArchive({ mongoUri, archivePath, drop = false }) {
  const args = [`--uri=${mongoUri}`, `--archive=${archivePath}`, "--gzip"];
  if (drop) args.push("--drop");

  return new Promise((resolve, reject) => {
    const proc = spawn("mongorestore", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    proc.on("error", (err) => reject(new Error(`Failed to execute mongorestore: ${err.message}`)));
    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`mongorestore exited with code ${code}: ${stderr.slice(0, 400)}`));
      }
      resolve({ restored: true });
    });
  });
}
