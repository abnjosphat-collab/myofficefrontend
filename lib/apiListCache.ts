interface ApiSnapshot<T> {
  data: T;
  receivedAt: number;
  bytes?: number;
}

export const PAGE_CACHE_MAX_AGE_MS = 60_000;

const MAX_SNAPSHOTS = 48;
const MAX_CACHED_ROWS = 5000;
const MAX_SNAPSHOT_BYTES = 3 * 1024 * 1024;
const MAX_CACHED_BYTES = 12 * 1024 * 1024;
const snapshots = new Map<string, ApiSnapshot<unknown>>();
const inFlight = new Map<string, Promise<ApiSnapshot<unknown>>>();
const adapters = new WeakMap<object, number>();
let nextAdapter = 0;
let generation = 0;
let cachedBytes = 0;

/** Isolate different response adapters even if they read the same URL. */
export function listCacheKey(scope: string, path: string, paged: boolean, adapter?: object): string {
  let adapterId = adapter && adapters.get(adapter);
  if (adapter && adapterId === undefined) {
    adapterId = ++nextAdapter;
    adapters.set(adapter, adapterId);
  }
  return JSON.stringify([scope, path, paged, adapterId ?? null]);
}

const resourceAdapter = {};

/** A resource read uses a different representation from a list on the same path. */
export function resourceCacheKey(scope: string, path: string): string {
  return listCacheKey(scope, path, false, resourceAdapter);
}

export function freshApiSnapshot<T>(key: string, maxAge = PAGE_CACHE_MAX_AGE_MS): ApiSnapshot<T> | undefined {
  const entry = snapshots.get(key);
  if (entry && Date.now() - entry.receivedAt < maxAge) {
    snapshots.delete(key);
    snapshots.set(key, entry);
    return entry as ApiSnapshot<T>;
  }
}

export function freshList(key: string, maxAge: number) {
  const entry = freshApiSnapshot<unknown[]>(key, maxAge);
  if (entry) return { rows: entry.data, receivedAt: entry.receivedAt };
}

/** The last snapshot for a key, however old, while it is still retained. Lets a reopening screen show its previous rows at once and refresh behind them; the caller keeps the key account-scoped and serves a freshness line from `receivedAt`. */
export function staleList(key: string) {
  const entry = snapshots.get(key);
  if (entry) return { rows: entry.data as unknown[], receivedAt: entry.receivedAt };
}

export function forgetApiSnapshot(key: string): void {
  cachedBytes -= snapshots.get(key)?.bytes ?? 0;
  snapshots.delete(key);
  inFlight.delete(key);
}

/** Detach the shared in-flight read for a key without dropping its snapshot. The detached read still settles for whoever holds it, but it no longer blocks or fills the key: a deliberate fresh attempt starts its own request now instead of inheriting a stale one. */
export function forgetInFlight(key: string): void {
  inFlight.delete(key);
}

/** A forbidden route must lose its snapshots without evicting unrelated permitted routes. */
export function invalidateApiPath(path: string): void {
  for (const key of new Set([...snapshots.keys(), ...inFlight.keys()])) {
    const [, cachedPath] = JSON.parse(key) as [string, string];
    if (new URL(cachedPath, 'http://localhost').pathname !== path) continue;
    forgetApiSnapshot(key);
  }
}

/** Drop dependent reads after a confirmed write or authorization change. */
export function invalidateApiLists(): void {
  generation += 1;
  snapshots.clear();
  inFlight.clear();
  cachedBytes = 0;
}

export function apiListGeneration(): number {
  return generation;
}

/**
 * Store a completed read. Loaders with their own AbortController can retain
 * successful results without sharing the request that produced them.
 */
export function rememberApiSnapshot<T>(key: string, data: T, started: number, receivedAt = Date.now()): void {
  if (started !== generation) return;
  const entry: ApiSnapshot<T> = { data, receivedAt };
  // Approximate the memory of this JSON payload, including large fields in short lists.
  try {
    entry.bytes = 2 * JSON.stringify(data).length;
  } catch {
    return;
  }
  cachedBytes -= snapshots.get(key)?.bytes ?? 0;
  snapshots.delete(key);
  if (entry.bytes <= MAX_SNAPSHOT_BYTES) {
    snapshots.set(key, entry);
    cachedBytes += entry.bytes;
  }
  for (const [oldestKey, previous] of snapshots) {
    if (snapshots.size <= MAX_SNAPSHOTS && cachedBytes <= MAX_CACHED_BYTES) break;
    cachedBytes -= previous.bytes ?? 0;
    snapshots.delete(oldestKey);
  }
}

/** Share network work without retaining failed or superseded snapshots. */
export function loadApiSnapshot<T>(
  key: string,
  load: () => Promise<T>,
  cacheable: (data: T) => boolean = () => true,
): Promise<ApiSnapshot<T>> {
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<ApiSnapshot<T>>;

  const started = generation;
  const request = load().then(data => {
    const entry: ApiSnapshot<T> = { data, receivedAt: Date.now() };
    if (started === generation && inFlight.get(key) === request && cacheable(data)) {
      rememberApiSnapshot(key, data, started, entry.receivedAt);
    }
    return entry;
  }).finally(() => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  });
  inFlight.set(key, request);
  return request;
}

export async function loadApiList(key: string, load: () => Promise<unknown[]>) {
  const entry = await loadApiSnapshot(key, async () => {
    const rows = await load();
    if (!Array.isArray(rows)) throw new Error('The server returned an unexpected response.');
    return rows;
  }, rows => rows.length <= MAX_CACHED_ROWS);
  return { rows: entry.data, receivedAt: entry.receivedAt };
}
