import { apiListGeneration, freshApiSnapshot, loadApiSnapshot, resourceCacheKey } from '@/lib/apiListCache';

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
  const generation = apiListGeneration();
  const snapshot = await loadApiSnapshot(key, read, data => data != null);
  if (generation !== apiListGeneration()) {
    // A write or session transition superseded this result. The next shell
    // refresh can request a new one under its confirmed account.
    throw new Error('The data changed while loading.');
  }
  return snapshot.data;
}
