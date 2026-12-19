import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkBackupFreshness,
  refreshBackup,
} from "../crons/backup-filtered-db";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  prepare: vi.fn(),
  statObject: vi.fn(),
  fPutObject: vi.fn(),
}));
vi.mock("@forge/utils/discord", () => ({ log: mocks.log }));
vi.mock("../scripts/seed_devdb", () => ({
  prepareFilteredBackup: mocks.prepare,
}));
vi.mock("@forge/api/minio/minio-client", () => ({
  minioClient: {
    bucketExists: () => true,
    statObject: mocks.statObject,
    fPutObject: mocks.fPutObject,
  },
}));

describe("development backup monitoring", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.prepare.mockImplementation((save: (file: string) => Promise<void>) =>
      save(import.meta.filename),
    );
  });
  it("alerts when a missed run leaves yesterday's file in storage", async () => {
    mocks.statObject.mockResolvedValue({
      size: 5,
      lastModified: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    await checkBackupFreshness();
    expect(mocks.log.mock.calls[0]?.[0]).toMatchObject({ color: "uhoh_red" });
    expect(JSON.stringify(mocks.log.mock.calls)).toContain("stale");
    mocks.statObject.mockResolvedValue({ size: 5, lastModified: new Date() });
    await checkBackupFreshness();
    expect(mocks.log).toHaveBeenCalledTimes(1);
  });
  it("reports a failed refresh without leaking the rejected row or credentials", async () => {
    mocks.prepare.mockRejectedValue(
      Object.assign(new Error("private detail"), { code: "ENOENT" }),
    );
    await refreshBackup();
    expect(mocks.fPutObject).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.log.mock.calls)).toContain("ENOENT");
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain(
      "private detail",
    );
  });
  it("checks both byte count and version before reporting success", async () => {
    const { size } = await import("node:fs/promises").then((fs) =>
      fs.stat(import.meta.filename),
    );
    mocks.fPutObject.mockResolvedValue({ etag: "new" });
    for (const [etag, bytes, color] of [
      ["old", size, "uhoh_red"],
      ["new", 0, "uhoh_red"],
      ["new", size, "success_green"],
    ] as const) {
      mocks.statObject.mockResolvedValue({
        size: bytes,
        etag,
        lastModified: new Date(),
      });
      await refreshBackup();
      expect(mocks.log).toHaveBeenLastCalledWith(
        expect.objectContaining({ color }),
      );
    }
  });
});
