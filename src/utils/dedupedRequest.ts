type Entry = { promise: Promise<unknown>; expiresAt: number };

const entries = new Map<string, Entry>();

/**
 * Share one in-flight request per key and reuse its result for `ttlMs`.
 * Rejected requests are evicted so the next call retries.
 */
export function dedupedRequest<T>(
  key: string,
  request: () => Promise<T>,
  ttlMs: number,
): Promise<T> {
  const now = Date.now();
  const existing = entries.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.promise as Promise<T>;
  }

  const promise = request();
  const entry: Entry = { promise, expiresAt: Number.POSITIVE_INFINITY };
  entries.set(key, entry);
  promise.then(
    () => {
      entry.expiresAt = Date.now() + ttlMs;
    },
    () => {
      if (entries.get(key) === entry) entries.delete(key);
    },
  );
  return promise;
}

export function stableRequestKey(prefix: string, payload: unknown): string {
  if (payload == null || typeof payload !== "object") {
    return `${prefix}:${String(payload)}`;
  }
  const record = payload as Record<string, unknown>;
  const sorted = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort()
    .map((k) => [k, record[k]]);
  return `${prefix}:${JSON.stringify(sorted)}`;
}
