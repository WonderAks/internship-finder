import type { Logger } from "../logger";

/** Keys that travel in the address must not end up in logs, in the database or on the Sources page. */
export const withoutKeys = (url: string) => url.replace(/([?&](?:app_id|app_key|api_key|token)=)[^&]*/gi, "$1hidden");

export class HttpError extends Error {
  readonly url: string;

  constructor(readonly status: number, url: string, readonly retryAfterMs: number | null = null) {
    super(`HTTP ${status} from ${withoutKeys(url)}`);
    this.url = withoutKeys(url);
    this.name = "HttpError";
  }
}

export type FetchOptions = {
  logger: Logger;
  maxAttempts?: number;
  timeoutMs?: number;
  /** Time (as from Date.now) after which no new request is started. Keeps one slow board from delaying the rest. */
  deadline?: number;
  baseDelayMs?: number;
  /** Called once per attempt, so that a run can report how many it needed. */
  onAttempt?: () => void;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

const MAX_DELAY_MS = 30_000;
/** Identifies the client without giving any personal details. */
const USER_AGENT = "internship-finder/1.0 (open-source student project)";

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Retry-After is either a number of seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** Exponential backoff with full jitter: a random wait between 0 and base * 2^(attempt - 1), capped. */
export function backoffDelay(attempt: number, baseMs: number, random: () => number): number {
  return Math.round(random() * Math.min(MAX_DELAY_MS, baseMs * 2 ** (attempt - 1)));
}

/** A 404 or 400 will not fix itself; rate limits, timeouts, server errors and dropped connections might. */
const isRetryable = (error: unknown): boolean =>
  error instanceof HttpError ? [408, 425, 429].includes(error.status) || error.status >= 500 : true;

export async function fetchJson(url: string, options: FetchOptions): Promise<unknown> {
  const { logger, maxAttempts = 4, timeoutMs = 30_000, baseDelayMs = 800, onAttempt } = options;
  const { fetchImpl = fetch, sleep: wait = sleep, random = Math.random } = options;

  for (let attempt = 1; ; attempt++) {
    if (options.deadline && Date.now() > options.deadline) throw new Error(`Stopped: the board took too long to answer (${withoutKeys(url)})`);
    onAttempt?.();
    try {
      const response = await fetchImpl(url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new HttpError(response.status, url, parseRetryAfter(response.headers.get("retry-after")));
      }
      return await response.json();
    } catch (error) {
      const retryAfter = error instanceof HttpError ? error.retryAfterMs : null;
      const tooLong = retryAfter !== null && retryAfter > MAX_DELAY_MS;
      const late = options.deadline !== undefined && Date.now() > options.deadline;
      if (late || attempt >= maxAttempts || !isRetryable(error) || tooLong) throw error;
      const delayMs = Math.max(retryAfter ?? 0, backoffDelay(attempt, baseDelayMs, random));
      logger.warn("request failed, retrying", { url: withoutKeys(url), attempt, delayMs, reason: String(error) });
      await wait(delayMs);
    }
  }
}
