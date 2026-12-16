import { HOME_PATH } from './return-path';

export const LOGIN_ROUTE = '/login';
export const PUBLIC_ROUTES: readonly string[] = [LOGIN_ROUTE];

/** For everyone, with or without a session; never redirected. */
export const OPEN_ROUTES: readonly string[] = ['/api/keepalive'];

export type AccessDecision =
  { type: 'continue' } | { type: 'redirect'; destination: string } | { type: 'unauthorized' };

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

/** `path` is the request pathname plus its query string. */
export function decideAccess(input: { path: string; authenticated: boolean }): AccessDecision {
  if (isOpenRoute(input.path)) return { type: 'continue' };
  const isPublic = isPublicRoute(input.path);
  if (input.authenticated) {
    return isPublic ? { type: 'redirect', destination: HOME_PATH } : { type: 'continue' };
  }
  if (isPublic) return { type: 'continue' };
  if (isApiRoute(input.path)) return { type: 'unauthorized' };
  return {
    type: 'redirect',
    destination: `${LOGIN_ROUTE}?next=${encodeURIComponent(input.path)}`,
  };
}
