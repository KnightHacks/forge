import type { JobSourceHttp } from "./types";

const FETCH_TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [250, 1_000] as const;

export class JobSourceFetchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    options?: ErrorOptions,
    readonly retryAfterMs?: number,
    readonly status?: number,
  ) {
    super(message, options);
    this.name = "JobSourceFetchError";
  }
}

function parseRetryAfter(value: string | null, nowMs = Date.now()) {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? Math.ceil(seconds * 1_000) : undefined;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isNaN(timestamp) ? undefined : Math.max(0, timestamp - nowMs);
}

/** Shared bounded fetch policy for public career source adapters. */
export function createJobSourceHttp(
  fetcher: typeof fetch = fetch,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
): JobSourceHttp {
  async function requestText(url: string, init: RequestInit = {}) {
    for (let attempt = 0; ; attempt++) {
      const headers = new Headers(init.headers);
      headers.set(
        "User-Agent",
        "KnightHacksForgeCron/1.0 (+https://github.com/KnightHacks/forge)",
      );
      let response: Response;
      try {
        response = await fetcher(url, {
          ...init,
          headers,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch (cause) {
        if (attempt < RETRY_DELAYS_MS.length) {
          await wait(RETRY_DELAYS_MS[attempt] ?? 0);
          continue;
        }
        throw new JobSourceFetchError(
          `Career source request failed for ${url}.`,
          true,
          { cause },
        );
      }

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        const retryAfterMs = parseRetryAfter(
          response.headers.get("Retry-After"),
        );
        const error = new JobSourceFetchError(
          `Career source returned HTTP ${response.status} for ${url}.`,
          retryable,
          undefined,
          retryAfterMs,
          response.status,
        );
        // Defer throttled sources to the scheduler; don't hold a lease while waiting.
        if (
          !retryable ||
          retryAfterMs !== undefined ||
          (response.status === 429 &&
            URL.parse(url)?.hostname.endsWith(".myworkdayjobs.com"))
        )
          throw error;
        if (attempt >= RETRY_DELAYS_MS.length) throw error;
        await wait(RETRY_DELAYS_MS[attempt] ?? 0);
        continue;
      }

      try {
        return await response.text();
      } catch (cause) {
        if (attempt < RETRY_DELAYS_MS.length) {
          await wait(RETRY_DELAYS_MS[attempt] ?? 0);
          continue;
        }
        throw new JobSourceFetchError(
          `Career source response could not be read for ${url}.`,
          true,
          { cause },
        );
      }
    }
  }

  return {
    async getText(url, init) {
      return requestText(url, init);
    },
    async getJson(url, init) {
      return JSON.parse(await requestText(url, init)) as unknown;
    },
    async postJson(url, body, init = {}) {
      const headers = new Headers(init.headers);
      headers.set("Accept", "application/json");
      headers.set("Content-Type", "application/json");
      const text = await requestText(url, {
        ...init,
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      return JSON.parse(text) as unknown;
    },
  };
}
