interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const MAX_ENTRIES = 500;

/** Reads an unexpired entry from the in-memory TTL cache. */
export function getCached<T>(key: string): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    store.delete(key);
    return undefined;
  }
  return entry.value as T;
}

/** Stores a value in the in-memory TTL cache with automatic oldest-entry eviction. */
export function setCached<T>(key: string, value: T, ttlMs = 30_000): T {
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

/** Removes all cached entries whose key starts with any of the provided prefixes. */
export function invalidateCachePrefix(...prefixes: string[]): void {
  for (const key of store.keys()) {
    if (prefixes.some(prefix => key.startsWith(prefix))) {
      store.delete(key);
    }
  }
}

/** Clears the entire server response cache (useful in tests or backups). */
export function clearCache(): void {
  store.clear();
}

export function getCacheStats() {
  return { size: store.size, maxEntries: MAX_ENTRIES };
}
