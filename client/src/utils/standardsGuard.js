/**
 * Pure dependency-free mutation guard for standards/instructions CRUD.
 * Prevents saving stale items from a previous topic/endpoint after a failed load or race.
 */
export function canMutateStandards({ hasLoaded, loadedUrl, targetUrl } = {}) {
  return Boolean(hasLoaded && loadedUrl && targetUrl && loadedUrl === targetUrl);
}
