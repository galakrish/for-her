import { ProviderError } from "./types";

export interface EngineTuningConfig {
  concurrencyLimit: number;
  batchSize: number;
  maxRetries: number;
  retryBaseMs: number;
  requestTimeoutMs: number;
  translationCacheTtlMs: number;
  languageCacheTtlMs: number;
}

function parseClampedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function getEngineTuningConfig(): EngineTuningConfig {
  return {
    concurrencyLimit: parseClampedInt(process.env.TRANSLATION_CONCURRENCY_LIMIT, 5, 1, 20),
    batchSize: parseClampedInt(process.env.TRANSLATION_BATCH_SIZE, 25, 1, 100),
    maxRetries: parseClampedInt(process.env.TRANSLATION_MAX_RETRIES, 3, 0, 6),
    retryBaseMs: parseClampedInt(process.env.TRANSLATION_RETRY_BASE_MS, 300, 50, 10_000),
    requestTimeoutMs: parseClampedInt(process.env.TRANSLATION_REQUEST_TIMEOUT_MS, 15_000, 1000, 60_000),
    translationCacheTtlMs: parseClampedInt(
      process.env.TRANSLATION_CACHE_TTL_MS,
      24 * 60 * 60 * 1000,
      1000,
      7 * 24 * 60 * 60 * 1000
    ),
    languageCacheTtlMs: parseClampedInt(
      process.env.TRANSLATION_LANGUAGE_CACHE_TTL_MS,
      6 * 60 * 60 * 1000,
      1000,
      7 * 24 * 60 * 60 * 1000
    ),
  };
}

export function parseCsvSet(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0)
  );
}

export function redactSecrets(input: string, secrets: Array<string | undefined>): string {
  let out = input;
  for (const s of secrets) {
    if (s && s.length >= 4) {
      out = out.split(s).join("[REDACTED]");
    }
  }
  out = out.replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[REDACTED]");
  return out;
}

export function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(30_000, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const diff = dateMs - Date.now();
    return diff > 0 ? Math.min(30_000, diff) : 0;
  }
  return null;
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) throw new Error("Chunk size must be positive.");
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function createConcurrencyLimiter(maxConcurrent: number): <T>(fn: () => Promise<T>) => Promise<T> {
  const limit = Math.max(1, maxConcurrent);
  let active = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    if (active >= limit) return;
    const task = queue.shift();
    if (!task) return;
    active++;
    task();
  };

  return <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const execute = () => {
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      };
      queue.push(execute);
      next();
    });
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries: number;
    baseDelayMs: number;
    sleepFn?: (ms: number) => Promise<void>;
    onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
  }
): Promise<T> {
  const delayFn = options.sleepFn ?? sleep;
  let attempt = 0;

  while (true) {
    try {
      return await operation();
    } catch (err) {
      const isProviderErr = err instanceof ProviderError;
      const retryable = isProviderErr ? err.retryable : err instanceof TypeError;
      if (!retryable || attempt >= options.maxRetries) {
        throw err;
      }
      const jitter = Math.round(Math.random() * Math.max(25, options.baseDelayMs * 0.25));
      const backoff = Math.min(15_000, options.baseDelayMs * 2 ** attempt + jitter);
      const waitMs =
        isProviderErr && err.retryAfterMs !== null ? Math.max(backoff, err.retryAfterMs) : backoff;
      attempt++;
      options.onRetry?.(attempt, waitMs, err);
      await delayFn(waitMs);
    }
  }
}

export function normalizeProviderCode(code: string): string {
  return code.trim().toLowerCase();
}

export function resolveProviderCodeMatch(
  requestedCode: string,
  supportedCodes: string[]
): string | null {
  const target = normalizeProviderCode(requestedCode);
  const exact = supportedCodes.find((c) => normalizeProviderCode(c) === target);
  if (exact) return exact;

  // Documented legacy ISO 639-1 aliases accepted by providers like Google Cloud Translation
  const aliasPairs: Record<string, string[]> = {
    he: ["iw"],
    iw: ["he"],
    id: ["in"],
    in: ["id"],
    jv: ["jw"],
    jw: ["jv"],
    nb: ["no"],
    nn: ["no"],
    zh: ["zh-cn", "zh-hans"],
  };
  const candidates = aliasPairs[target] ?? [];
  for (const cand of candidates) {
    const hit = supportedCodes.find((c) => normalizeProviderCode(c) === cand);
    if (hit) return hit;
  }

  return null;
}
