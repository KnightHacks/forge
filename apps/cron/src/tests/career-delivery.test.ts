import { beforeEach, describe, expect, it, vi } from "vitest";

import "../crons/career-delivery";

const { delivery, digest, scheduled } = vi.hoisted(() => ({
  delivery: vi.fn(),
  digest: vi.fn(),
  scheduled: new Map<string, () => Promise<void>>(),
}));

vi.mock("@forge/api/job-board.server", () => ({
  runJobDeliveryCycle: delivery,
  runJobDigestCycle: digest,
}));
vi.mock("../structs/CronBuilder", () => ({
  CronBuilder: class {
    addCron(expression: string, executor: () => Promise<void>) {
      scheduled.set(expression, executor);
      return this;
    }
  },
}));

describe("career delivery cron", () => {
  beforeEach(() => vi.clearAllMocks());

  it("runs job posts and digests every minute, each despite the other failing", async () => {
    const run = scheduled.get("* * * * *");
    if (!run) throw new Error("Missing career delivery cron.");
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    delivery.mockRejectedValueOnce(new Error("Discord down"));
    digest.mockResolvedValueOnce([]);
    await run();
    delivery.mockResolvedValueOnce({});
    digest.mockRejectedValueOnce(new Error("Discord down"));
    await run();

    expect(delivery).toHaveBeenCalledTimes(2);
    expect(digest).toHaveBeenCalledTimes(2);
  });
});
