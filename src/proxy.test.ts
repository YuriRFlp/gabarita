import { NextRequest, NextResponse } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  user: null as { id: string } | null,
  authUnavailable: false,
  from: vi.fn(),
}));
const readSavedTheme = vi.hoisted(() => vi.fn());

vi.mock('@/shared/supabase', () => ({
  refreshSession: async (request: NextRequest) => {
    const response = NextResponse.next({ request });
    response.cookies.set('sb-session', 'cleared');
    return {
      response,
      client: { from: session.from },
      user: session.user,
      authUnavailable: session.authUnavailable,
    };
  },
}));
vi.mock('@/modules/settings', () => ({
  applyThemeCacheInProxy: vi.fn(),
  readSavedTheme,
  readThemeCookieFromRequest: vi.fn(),
  themeToSync: vi.fn(),
}));

import { config, proxy } from './proxy';

const matches = (path: string) =>
  unstable_doesMiddlewareMatch({ config, url: `http://localhost${path}` });

describe('SPEC-021 CA-1 — proxy matcher', () => {
  it.each(['/sw.js', '/manifest.webmanifest'])('does not run the proxy for %s', (path) => {
    expect(matches(path)).toBe(false);
  });

  it.each([
    '/review',
    '/review/offline',
    '/api/review/sync',
    '/api/review/snapshot',
    '/api/auth/logout',
    '/topics',
  ])('still runs the proxy for %s', (path) => {
    expect(matches(path)).toBe(true);
  });

  it.each(['/sw.jsx', '/sw.js/x', '/manifest.webmanifestx'])(
    'runs the proxy for a path that only starts like the worker or the manifest: %s',
    (path) => {
      expect(matches(path)).toBe(true);
    },
  );
});

describe('SPEC-021 CA-2 — API without a session', () => {
  beforeEach(() => {
    session.user = null;
    session.authUnavailable = false;
    session.from.mockReset();
    readSavedTheme.mockReset();
  });

  it.each([
    ['POST', '/api/review/sync'],
    ['GET', '/api/review/snapshot'],
  ])('answers %s %s with 401 JSON, no-store and no database query', async (method, path) => {
    const response = await proxy(
      new NextRequest(`http://localhost${path}`, {
        method,
        headers: { 'sec-fetch-dest': 'document' },
      }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unauthenticated' });
    expect(response.cookies.get('sb-session')?.value).toBe('cleared');
    expect(session.from).not.toHaveBeenCalled();
    expect(readSavedTheme).not.toHaveBeenCalled();
  });

  it('still redirects a page without a session to the login', async () => {
    const response = await proxy(new NextRequest('http://localhost/review'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost/login?next=%2Freview');
  });

  it('lets a request with a session reach the API route', async () => {
    session.user = { id: 'user-1' };

    const response = await proxy(
      new NextRequest('http://localhost/api/review/sync', { method: 'POST' }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('SPEC-021 § 11.6 — auth server unavailable', () => {
  beforeEach(() => {
    session.user = null;
    session.authUnavailable = true;
    session.from.mockReset();
  });

  it.each([
    ['POST', '/api/auth/logout'],
    ['POST', '/api/review/sync'],
    ['GET', '/api/review/snapshot'],
  ])('answers %s %s with 503 JSON and no-store, not 401', async (method, path) => {
    const response = await proxy(new NextRequest(`http://localhost${path}`, { method }));

    expect(response.status).toBe(503);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(response.cookies.get('sb-session')?.value).toBe('cleared');
    expect(session.from).not.toHaveBeenCalled();
  });

  it('still redirects a page to the login', async () => {
    const response = await proxy(new NextRequest('http://localhost/review'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost/login?next=%2Freview');
  });
});
