interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  tags: string[];
}

/**
 * Lightweight, bounded in-memory TTL cache with tag-based invalidation.
 * Eliminates repeated high-latency Cloud SQL WAN round-trips on read-heavy endpoints.
 */
export class ResponseCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 250) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number, tags: string[] = [], now = Date.now()): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: now + Math.max(0, ttlMs),
      tags,
    });
  }

  invalidateKey(key: string): void {
    this.store.delete(key);
  }

  invalidateTag(tag: string): number {
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (entry.tags.includes(tag)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export const serverResponseCache = new ResponseCache(300);
