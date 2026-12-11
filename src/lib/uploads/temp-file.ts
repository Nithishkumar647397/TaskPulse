import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const TEMP_DIR = path.join(os.tmpdir(), "taskpulse-uploads");
const MAX_TEMP_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes any leftover temporary upload files older than 24 hours.
 */
export async function sweepExpiredTempFiles(): Promise<void> {
  try {
    const entries = await fs.readdir(TEMP_DIR, { withFileTypes: true });
    const now = Date.now();
    await Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map(async (entry) => {
          const fullPath = path.join(TEMP_DIR, entry.name);
          try {
            const stats = await fs.stat(fullPath);
            if (now - stats.mtimeMs >= MAX_TEMP_AGE_MS) {
              await fs.unlink(fullPath);
            }
          } catch {
            // Ignore already-deleted files
          }
        }),
    );
  } catch {
    // Directory may not exist yet
  }
}

/**
 * Writes a transient file during processing and guarantees deletion via cleanup().
 */
export async function withTempUploadFile<T>(
  extension: string,
  buffer: Buffer,
  handler: (tempFilePath: string) => Promise<T>,
): Promise<T> {
  await sweepExpiredTempFiles();
  await fs.mkdir(TEMP_DIR, { recursive: true });
  const tempName = `${crypto.randomUUID()}${extension}`;
  const tempPath = path.join(TEMP_DIR, tempName);

  await fs.writeFile(tempPath, buffer);
  try {
    return await handler(tempPath);
  } finally {
    try {
      await fs.unlink(tempPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}
