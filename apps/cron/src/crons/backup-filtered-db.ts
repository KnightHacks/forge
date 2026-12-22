import { stat } from "node:fs/promises";

import { minioClient } from "@forge/api/minio/minio-client";
import { MINIO } from "@forge/consts";
import { logger } from "@forge/utils";
import * as discord from "@forge/utils/discord";

import { prepareFilteredBackup } from "../scripts/seed_devdb";
import { CronBuilder } from "../structs/CronBuilder";

const bucket = "dev-db-backups";
const key = "backup.sql";

async function report(message: string, ok: boolean) {
  if (ok) logger.log(message);
  else logger.error(message);
  try {
    await discord.log({
      title: "Filtered development backup",
      message,
      color: ok ? "success_green" : "uhoh_red",
      userId: "Host",
    });
  } catch {
    logger.error("Could not send the backup status to Discord.");
  }
}

export async function refreshBackup() {
  let stage = "preparing the filtered copy";
  try {
    await prepareFilteredBackup(async (file) => {
      stage = "publishing to MinIO";
      const { size } = await stat(file);
      if (!size) throw new Error("Empty export");
      if (!(await minioClient.bucketExists(bucket)))
        await minioClient.makeBucket(bucket, MINIO.BUCKET_REGION);
      const upload = await minioClient.fPutObject(bucket, key, file, {
        "Content-Type": "text/plain",
      });
      stage = "checking the uploaded object";
      const saved = await minioClient.statObject(bucket, key);
      if (saved.etag !== upload.etag || saved.size !== size)
        throw new Error("Upload mismatch");
      logger.log(
        `Verified ${size} bytes at ${saved.lastModified.toISOString()}`,
      );
      stage = "cleaning up the scratch database";
    });
  } catch (error) {
    // Provider and database errors can include credentials or a rejected row.
    const code =
      error instanceof Error && "code" in error ? String(error.code) : "";
    const reason = /^[A-Za-z0-9_]{1,24}$/.test(code) ? ` (${code})` : "";
    await report(
      `Failed while ${stage}${reason}. Check the Cron logs before retrying.`,
      false,
    );
    return;
  }
  await report(
    "Verified a new development backup. Run pnpm db:pull to restore it.",
    true,
  );
}

// Check the object independently. A missed invocation produces no exit code.
export async function checkBackupFreshness() {
  try {
    const saved = await minioClient.statObject(bucket, key);
    const last = saved.lastModified.toISOString();
    if (
      !saved.size ||
      Date.now() - saved.lastModified.getTime() > 24 * 60 * 60 * 1000
    ) {
      await report(
        `Development backup is empty or stale. Last upload at ${last}.`,
        false,
      );
    } else {
      logger.log(
        `Development backup verified at ${last} (${saved.size} bytes)`,
      );
    }
  } catch {
    await report("Could not verify the development backup in MinIO.", false);
  }
}

export const backupFilteredDb = new CronBuilder({
  name: "backup filtered db",
  color: 4,
})
  .addCron("0 8 * * *", refreshBackup)
  .addCron("0 9 * * *", checkBackupFreshness);
