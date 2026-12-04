import { HOME_PATH } from './return-path';

export const LOGIN_ROUTE = '/login';
export const PUBLIC_ROUTES: readonly string[] = [LOGIN_ROUTE];

/** For everyone, with or without a session; never redirected. */
export const OPEN_ROUTES: readonly string[] = ['/api/keepalive'];

export type AccessDecision = { type: 'continue' } | { type: 'redirect'; destination: string };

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

/** `path` is the request pathname plus its query string. */
export function decideAccess(input: { path: string; authenticated: boolean }): AccessDecision {
  if (isOpenRoute(input.path)) return { type: 'continue' };
  const isPublic = isPublicRoute(input.path);
  if (input.authenticated) {
    return isPublic ? { type: 'redirect', destination: HOME_PATH } : { type: 'continue' };
  }
  if (isPublic) return { type: 'continue' };
  return {
    type: 'redirect',
    destination: `${LOGIN_ROUTE}?next=${encodeURIComponent(input.path)}`,
  };
}
