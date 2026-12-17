import { HOME_PATH } from './return-path';

export const LOGIN_ROUTE = '/login';
export const PUBLIC_ROUTES: readonly string[] = [LOGIN_ROUTE];

/** For everyone, with or without a session; never redirected. */
export const OPEN_ROUTES: readonly string[] = ['/api/keepalive'];

export type AccessDecision =
  | { type: 'continue' }
  | { type: 'redirect'; destination: string }
  | { type: 'unauthorized' }
  | { type: 'unavailable' };

const API_PREFIX = '/api';

function routeOf(path: string): string {
  return path.split(/[?#]/, 1)[0] ?? '';
}

function isOpenRoute(path: string): boolean {
  const route = routeOf(path);
  return OPEN_ROUTES.some((open) => route === open || route.startsWith(`${open}/`));
}

function isPublicRoute(path: string): boolean {
  const route = routeOf(path);
  return PUBLIC_ROUTES.some(
    (publicRoute) => route === publicRoute || route.startsWith(`${publicRoute}/`),
  );
}

// A fetch from the offline queue must tell an expired session apart from any other answer, and a
// redirect to the login page would reach it as a 200 with HTML (ADR-027 item 4).
function isApiRoute(path: string): boolean {
  const route = routeOf(path);
  return route === API_PREFIX || route.startsWith(`${API_PREFIX}/`);
}

/**
 * `path` is the request pathname plus its query string. `authUnavailable`: the auth server did not
 * answer, so "no user" is not "no session".
 */
export function decideAccess(input: {
  path: string;
  authenticated: boolean;
  authUnavailable?: boolean;
}): AccessDecision {
  if (isOpenRoute(input.path)) return { type: 'continue' };
  const isPublic = isPublicRoute(input.path);
  if (input.authenticated) {
    return isPublic ? { type: 'redirect', destination: HOME_PATH } : { type: 'continue' };
  }
  if (isPublic) return { type: 'continue' };
  // A 401 would tell the page the session is over, and "Sair" would erase the device's offline
  // data with the session still valid (SPEC-021 § 11.6). Pages keep the login redirect.
  if (isApiRoute(input.path)) {
    return input.authUnavailable ? { type: 'unavailable' } : { type: 'unauthorized' };
  }
  return {
    type: 'redirect',
    destination: `${LOGIN_ROUTE}?next=${encodeURIComponent(input.path)}`,
  };
}
