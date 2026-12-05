interface ListSnapshot {
  rows: unknown[];
  receivedAt: number;
  bytes?: number;
}

const MAX_SNAPSHOTS = 24;
const MAX_CACHED_ROWS = 5000;
const MAX_SNAPSHOT_BYTES = 3 * 1024 * 1024;
const MAX_CACHED_BYTES = 12 * 1024 * 1024;
const snapshots = new Map<string, ListSnapshot>();
const inFlight = new Map<string, Promise<ListSnapshot>>();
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

export function freshList(key: string, maxAge: number): ListSnapshot | undefined {
  const entry = snapshots.get(key);
  if (entry && Date.now() - entry.receivedAt < maxAge) return entry;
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

/** Share network work without retaining failed or superseded snapshots. */
export function loadApiList(key: string, load: () => Promise<unknown[]>): Promise<ListSnapshot> {
  const pending = inFlight.get(key);
  if (pending) return pending;

  const started = generation;
  const request = load().then(rows => {
    if (!Array.isArray(rows)) throw new Error('The server returned an unexpected response.');
    const entry: ListSnapshot = { rows, receivedAt: Date.now() };
    if (started === generation && rows.length <= MAX_CACHED_ROWS) {
      // Approximate the memory of this JSON payload, including large fields in short lists.
      try {
        entry.bytes = 2 * JSON.stringify(rows).length;
      } catch {
        return entry;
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
    return entry;
  }).finally(() => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  });
  inFlight.set(key, request);
  return request;
}
