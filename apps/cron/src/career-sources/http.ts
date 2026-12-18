import type { JobSourceHttp } from "./types";

const FETCH_TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [250, 1_000] as const;

export class JobSourceFetchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "JobSourceFetchError";
  }
}

/** Shared bounded fetch policy for public career source adapters. */
export function createJobSourceHttp(
  fetcher: typeof fetch = fetch,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
): JobSourceHttp {
  async function requestText(url: string, init: RequestInit = {}) {
    for (let attempt = 0; ; attempt++) {
      try {
        const headers = new Headers(init.headers);
        headers.set(
          "User-Agent",
          "KnightHacksForgeCron/1.0 (+https://github.com/KnightHacks/forge)",
        );
        const response = await fetcher(url, {
          ...init,
          headers,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!response.ok) {
          const retryable = response.status === 429 || response.status >= 500;
          const error = new JobSourceFetchError(
            `Career source returned HTTP ${response.status} for ${url}.`,
            retryable,
          );
          const retryDelay = RETRY_DELAYS_MS[attempt];
          if (!retryable || retryDelay === undefined) throw error;
          await wait(retryDelay);
          continue;
        }
        return await response.text();
      } catch (error) {
        const retryable =
          !(error instanceof JobSourceFetchError) || error.retryable;
        const retryDelay = RETRY_DELAYS_MS[attempt];
        if (!retryable || retryDelay === undefined) {
          if (error instanceof JobSourceFetchError) throw error;
          throw new JobSourceFetchError(
            `Career source request failed for ${url}.`,
            true,
            { cause: error },
          );
        }
        await wait(retryDelay);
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
