import crypto from "node:crypto";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private hits = 0;
  private misses = 0;

  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      this.misses++;
      return undefined;
    }
    // Refresh insertion order for basic LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + ttlMs });
  }

  clear(): void {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
  }

  stats(): { entries: number; hits: number; misses: number; maxEntries: number } {
    return {
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
      maxEntries: this.maxEntries,
    };
  }
}

export function buildTranslationCacheKey(params: {
  providerId: string;
  sourceCode: string;
  targetCode: string;
  text: string;
}): string {
  const hash = crypto.createHash("sha256").update(params.text, "utf8").digest("hex");
  return `${params.providerId}|${params.sourceCode.toLowerCase()}|${params.targetCode.toLowerCase()}|${hash}`;
}

export interface TranslationCacheValue {
  translatedText: string;
  providerId: string;
  providerName: string;
  sourceCode: string;
  targetCode: string;
  cachedAt: string;
}

const globalCaches = globalThis as typeof globalThis & {
  __mllTranslationCache?: TtlCache<TranslationCacheValue>;
};

export function getGlobalTranslationCache(): TtlCache<TranslationCacheValue> {
  if (!globalCaches.__mllTranslationCache) {
    globalCaches.__mllTranslationCache = new TtlCache<TranslationCacheValue>(10_000);
  }
  return globalCaches.__mllTranslationCache;
}
