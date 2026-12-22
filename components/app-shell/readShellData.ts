import { freshApiSnapshot, loadApiSnapshot, resourceCacheKey } from '@/lib/apiListCache';

/** Share recent successful responses across shell mounts and simultaneous refreshes. */
export async function readShellData<T>(
  scope: string | null,
  path: string,
  maxAge: number,
  read: () => Promise<T>,
): Promise<T> {
  if (!scope) return read();
  const key = resourceCacheKey(scope, path);
  const cached = freshApiSnapshot<T>(key, maxAge);
  if (cached) return cached.data;
  const snapshot = await loadApiSnapshot(key, read, data => data != null);
  // A write elsewhere during the read bumps the cache generation, which stops
  // this answer being CACHED (loadApiSnapshot's job) — but the data itself is
  // fresh from the network and must still reach the caller. Throwing it away
  // (the old behaviour) made bell sources report "failed" after any concurrent
  // write even though the read succeeded (owner audit, 22 Dec 2026). Callers
  // scope-guard their state, so a superseded answer cannot leak across accounts.
  return snapshot.data;
}
