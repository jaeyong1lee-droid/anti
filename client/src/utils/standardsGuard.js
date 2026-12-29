/**
 * Pure dependency-free mutation guard for standards/instructions CRUD.
 * Prevents saving stale items from a previous topic/endpoint after a failed load or race.
 */
export function canMutateStandards({ hasLoaded, loadedUrl, targetUrl } = {}) {
  return Boolean(hasLoaded && loadedUrl && targetUrl && loadedUrl === targetUrl);
}

/**
 * Decides how to reconcile a successful standards POST response when a reopen
 * may have started while the mutation was in flight.
 */
export function resolvePostMutationSync({ postToken, currentToken, activeUrl, postUrl } = {}) {
  if (postToken === currentToken) return 'apply';
  if (activeUrl && postUrl && activeUrl === postUrl) return 'refresh';
  return 'ignore';
}
