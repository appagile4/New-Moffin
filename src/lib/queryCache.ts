export const DEFAULT_STALE_TIME_MS = 20_000;
export const STATS_STALE_TIME_MS = 30_000;
export const STATIC_STALE_TIME_MS = 60_000;

export function isCacheFresh(
  lastFetchedAt: number | null | undefined,
  staleTimeMs = DEFAULT_STALE_TIME_MS
): boolean {
  if (!lastFetchedAt) return false;
  return Date.now() - lastFetchedAt < staleTimeMs;
}
