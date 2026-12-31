import { describe, expect, it, vi } from "vitest";

import type { JobSourceAdapter } from "../career-sources/types";
import {
  createJobSourceHttp,
  JobSourceFetchError,
} from "../career-sources/http";
import { makeSnapshot } from "../career-sources/mapping";
import { pollCareerSources } from "../career-sources/polling";

function adapter(
  boardKey: string,
  fetch: JobSourceAdapter["fetch"],
  provider = "test",
): JobSourceAdapter {
  return {
    id: `test:${boardKey}`,
    source: { provider, boardKey, label: boardKey },
    fetch,
  };
}

function storeFor(
  sources: {
    id: string;
    provider: string;
    boardKey: string;
    claimToken: string | null;
    pollIntervalSeconds: number;
  }[],
) {
  const order: string[] = [];
  const store = {
    register: vi.fn(() => {
      order.push("register");
      return Promise.resolve();
    }),
    claimDue: vi.fn(({ workday }: { workday: "only" | "exclude" }) => {
      const index = sources.findIndex(
        ({ provider }) => (provider === "workday") === (workday === "only"),
      );
      if (index < 0) return Promise.resolve([]);
      if (workday === "exclude") order.push("claim");
      return Promise.resolve(sources.splice(index, 1));
    }),
    ingest: vi.fn(() => Promise.resolve(undefined)),
    complete: vi.fn(() => Promise.resolve(true)),
    fail: vi.fn(() => Promise.resolve(true)),
    closeExpired: vi.fn(() => {
      order.push("closeExpired");
      return Promise.resolve(0);
    }),
  };
  return { order, store };
}

describe("career source polling", () => {
  it("registers the catalog and ingests a claimed source snapshot", async () => {
    const dueBefore = new Date("2026-12-19T00:00:00Z");
    const completedAt = new Date("2026-12-19T00:00:20Z");
    const now = vi
      .fn(() => completedAt.getTime())
      .mockReturnValueOnce(dueBefore.getTime());
    const source = {
      id: "source-1",
      provider: "test",
      boardKey: "one",
      claimToken: "claim-1",
      pollIntervalSeconds: 900,
    };
    const { order, store } = storeFor([source]);
    const fetch = vi.fn(() =>
      Promise.resolve(
        makeSnapshot(
          { provider: "test", boardKey: "one", label: "one" },
          [],
          "rolling",
        ),
      ),
    );

    const result = await pollCareerSources({
      adapters: [adapter("one", fetch)],
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
      now,
    });

    expect(order).toEqual(["register", "claim", "closeExpired"]);
    expect(store.register).toHaveBeenCalledWith(
      [{ provider: "test", boardKey: "one", label: "one" }],
      [],
    );
    expect(fetch).toHaveBeenCalledOnce();
    expect(store.ingest).toHaveBeenCalledOnce();
    expect(store.claimDue).toHaveBeenCalledWith({
      workday: "exclude",
      dueBefore,
    });
    expect(store.complete).toHaveBeenCalledWith({
      id: "source-1",
      claimToken: "claim-1",
      pollIntervalSeconds: 900,
      dueBefore,
      now: completedAt,
    });
    expect(result).toEqual({
      claimed: 1,
      succeeded: 1,
      failed: 0,
      skipped: 0,
      expired: 0,
      failures: [],
      skippedRowsBySource: [],
    });
  });

  it.each([false, true])(
    "continues after an adapter fails (failure write rejects: %s)",
    async (rejectWrite) => {
      const dueBefore = new Date("2026-12-19T00:00:00Z");
      const failedAt = new Date("2026-12-19T00:00:20Z");
      const now = vi
        .fn(() => failedAt.getTime())
        .mockReturnValueOnce(dueBefore.getTime());
      const { store } = storeFor([
        {
          id: "source-1",
          provider: "test",
          boardKey: "broken",
          claimToken: "claim-1",
          pollIntervalSeconds: 900,
        },
        {
          id: "source-2",
          provider: "test",
          boardKey: "healthy",
          claimToken: "claim-2",
          pollIntervalSeconds: 900,
        },
      ]);
      if (rejectWrite)
        store.fail.mockRejectedValueOnce(new Error("DB unavailable"));
      const healthyFetch = vi.fn(() =>
        Promise.resolve(
          makeSnapshot(
            { provider: "test", boardKey: "healthy", label: "healthy" },
            [],
            "rolling",
          ),
        ),
      );

      const result = await pollCareerSources({
        adapters: [
          adapter("broken", () =>
            Promise.reject(new Error("upstream unavailable")),
          ),
          adapter("healthy", healthyFetch),
        ],
        destinations: {},
        http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
        store,
        now,
        concurrency: 1,
      });

      expect(store.fail).toHaveBeenCalledWith({
        id: "source-1",
        claimToken: "claim-1",
        pollIntervalSeconds: 900,
        dueBefore,
        now: failedAt,
        retryDelaySeconds: 0,
        error: "Error: upstream unavailable",
      });
      expect(healthyFetch).toHaveBeenCalledOnce();
      expect(store.complete).toHaveBeenCalledOnce();
      expect(result).toEqual({
        claimed: 2,
        succeeded: 1,
        failed: 1,
        skipped: 0,
        expired: 0,
        failures: [
          { sourceId: "source-1", error: "Error: upstream unavailable" },
        ],
        skippedRowsBySource: [],
      });
    },
  );

  it("schedules rate-limited sources after the requested Retry-After interval", async () => {
    const { store } = storeFor([
      {
        id: "source-1",
        provider: "test",
        boardKey: "throttled",
        claimToken: "claim-1",
        pollIntervalSeconds: 900,
      },
    ]);

    await pollCareerSources({
      adapters: [
        adapter("throttled", () =>
          Promise.reject(
            new JobSourceFetchError("HTTP 429", true, undefined, 1_200_500),
          ),
        ),
      ],
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
    });

    expect(store.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "source-1",
        pollIntervalSeconds: 900,
        retryDelaySeconds: 1_201,
        error: "JobSourceFetchError: HTTP 429",
      }),
    );
  });

  it("rejects an adapter that returns another source's snapshot", async () => {
    const { store } = storeFor([
      {
        id: "source-1",
        provider: "test",
        boardKey: "one",
        claimToken: "claim-1",
        pollIntervalSeconds: 900,
      },
    ]);

    const result = await pollCareerSources({
      adapters: [
        adapter("one", () =>
          Promise.resolve(
            makeSnapshot(
              { provider: "test", boardKey: "wrong", label: "wrong" },
              [],
              "rolling",
            ),
          ),
        ),
      ],
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
    });

    expect(store.ingest).not.toHaveBeenCalled();
    expect(store.fail).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      claimed: 1,
      succeeded: 0,
      failed: 1,
      skipped: 0,
      expired: 0,
      failures: [{ sourceId: "source-1" }],
    });
  });

  it("does not poll a claimed row when another worker owns its lease", async () => {
    const { store } = storeFor([
      {
        id: "source-1",
        provider: "test",
        boardKey: "one",
        claimToken: null,
        pollIntervalSeconds: 900,
      },
    ]);
    const fetch = vi.fn();

    const result = await pollCareerSources({
      adapters: [adapter("one", fetch)],
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
    });

    expect(fetch).not.toHaveBeenCalled();
    expect(result).toEqual({
      claimed: 1,
      succeeded: 0,
      failed: 0,
      skipped: 1,
      expired: 0,
      failures: [],
      skippedRowsBySource: [],
    });
  });

  it("reports one row skip summary and still ingests the snapshot", async () => {
    const source = {
      id: "source-1",
      provider: "test",
      boardKey: "one",
      claimToken: "claim-1",
      pollIntervalSeconds: 900,
    };
    const { store } = storeFor([source]);
    const snapshot = makeSnapshot(
      { provider: "test", boardKey: "one", label: "one" },
      [],
      "full",
      new Date(),
      { invalid_listing: 2, editorial_note: 1 },
    );
    const result = await pollCareerSources({
      adapters: [adapter("one", () => Promise.resolve(snapshot))],
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
    });
    expect(store.ingest).toHaveBeenCalledWith(
      snapshot,
      {},
      {
        id: source.id,
        claimToken: source.claimToken,
      },
    );
    expect(result.skippedRowsBySource).toEqual([
      {
        sourceId: "source-1",
        provider: "test",
        boardKey: "one",
        total: 3,
        reasons: { invalid_listing: 2, editorial_note: 1 },
      },
    ]);
    expect(result).toMatchObject({ succeeded: 1, skipped: 0 });
  });

  it.each([
    [undefined, 1_800, false],
    ["172800", 172_800, true],
  ])(
    "pauses Workday across ticks after a 429 with Retry-After %s",
    async (retryAfter, cooldownSeconds, rejectWrite) => {
      const workdayState = { resumeAt: 0 };
      const now = () => Date.UTC(2026, 11, 19);
      const { store } = storeFor([
        {
          id: "blocked",
          provider: "workday",
          boardKey: "blocked",
          claimToken: "one",
          pollIntervalSeconds: 900,
        },
        {
          id: "waiting",
          provider: "workday",
          boardKey: "waiting",
          claimToken: "two",
          pollIntervalSeconds: 900,
        },
        {
          id: "healthy",
          provider: "test",
          boardKey: "healthy",
          claimToken: "three",
          pollIntervalSeconds: 900,
        },
      ]);
      if (rejectWrite)
        store.fail.mockRejectedValueOnce(new Error("DB unavailable"));
      const fetcher = vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response(null, {
            status: 429,
            headers: retryAfter ? { "Retry-After": retryAfter } : {},
          }),
        ),
      );
      const healthyFetch = vi.fn(() =>
        Promise.resolve(
          makeSnapshot(
            { provider: "test", boardKey: "healthy", label: "healthy" },
            [],
            "rolling",
          ),
        ),
      );
      const waitingFetch = vi.fn<JobSourceAdapter["fetch"]>();
      const options = {
        adapters: [
          adapter(
            "blocked",
            async (http) => {
              await http.postJson(
                "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/jobs",
                {},
              );
              throw new Error("Expected Workday to return 429.");
            },
            "workday",
          ),
          adapter("waiting", waitingFetch, "workday"),
          adapter("healthy", healthyFetch),
        ],
        destinations: {},
        http: createJobSourceHttp(fetcher),
        store,
        workdayState,
        now,
      };
      const result = await pollCareerSources(options);
      const next = await pollCareerSources(options);
      expect(result).toMatchObject({
        claimed: 2,
        succeeded: 1,
        failed: 1,
        workdayResumeAt: new Date(
          now() + cooldownSeconds * 1_000,
        ).toISOString(),
      });
      expect(fetcher).toHaveBeenCalledOnce();
      expect(waitingFetch).not.toHaveBeenCalled();
      expect(next.claimed).toBe(0);
      expect(healthyFetch).toHaveBeenCalledOnce();
      expect(store.fail).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "blocked",
          pollIntervalSeconds: 900,
          retryDelaySeconds: cooldownSeconds,
        }),
      );
    },
  );

  it("paces Workday claims and stops after ten boards in one tick", async () => {
    const sources = Array.from({ length: 12 }, (_, index) => ({
      id: String(index),
      provider: "workday",
      boardKey: String(index),
      claimToken: String(index),
      pollIntervalSeconds: 900,
    }));
    const adapters = sources.map(({ boardKey }) =>
      adapter(
        boardKey,
        () =>
          Promise.resolve(
            makeSnapshot(
              { provider: "workday", boardKey, label: boardKey },
              [],
              "rolling",
            ),
          ),
        "workday",
      ),
    );
    const { store } = storeFor(sources);
    const wait = vi.fn(() => Promise.resolve());
    const result = await pollCareerSources({
      adapters,
      destinations: {},
      http: { getText: vi.fn(), getJson: vi.fn(), postJson: vi.fn() },
      store,
      wait,
    });
    expect(result).toMatchObject({ claimed: 10, succeeded: 10 });
    expect(sources).toHaveLength(2);
    expect(wait).toHaveBeenCalledTimes(9);
    expect(wait).toHaveBeenCalledWith(2_000);
  });
});
