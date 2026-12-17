export const END_SESSION_TIMEOUT_MS = 10_000; // SPEC-021 Q17

export const LOGOUT_ENDPOINT = '/api/auth/logout';

export type EndSessionResult = 'ended' | 'offline' | 'failed';

/**
 * Asks the server to end the session. 204 and 401 (no session left, answered by the proxy) are
 * 'ended'; a rejected request is 'offline'; the deadline and any other status are 'failed'.
 * Never rejects.
 */
export async function endSession(
  options: { timeoutMs?: number; fetcher?: typeof fetch } = {},
): Promise<EndSessionResult> {
  const { timeoutMs = END_SESSION_TIMEOUT_MS, fetcher = fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(LOGOUT_ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    });
    return response.status === 204 || response.status === 401 ? 'ended' : 'failed';
  } catch {
    // An abort only comes from the deadline: the server may have acted, so it is not "offline".
    return controller.signal.aborted ? 'failed' : 'offline';
  } finally {
    clearTimeout(timer);
  }
}

/** Kept apart so tests can watch the navigation, which jsdom does not perform. */
export function navigateTo(path: string): void {
  window.location.replace(path);
}
