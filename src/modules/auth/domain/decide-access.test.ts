import { describe, expect, it } from 'vitest';
import { decideAccess } from './decide-access';

describe('decideAccess', () => {
  it('redirects a visitor without a session to /login with the requested route', () => {
    expect(decideAccess({ path: '/review?day=today', authenticated: false })).toEqual({
      type: 'redirect',
      destination: '/login?next=%2Freview%3Fday%3Dtoday',
    });
  });

  it('redirects a visitor without a session who requests the home page', () => {
    expect(decideAccess({ path: '/', authenticated: false })).toEqual({
      type: 'redirect',
      destination: '/login?next=%2F',
    });
  });

  it('lets a visitor without a session open /login, with or without a query string', () => {
    expect(decideAccess({ path: '/login', authenticated: false })).toEqual({ type: 'continue' });
    expect(decideAccess({ path: '/login?next=%2Fx', authenticated: false })).toEqual({
      type: 'continue',
    });
  });

  it('does not treat a route that only starts with "login" as public', () => {
    expect(decideAccess({ path: '/loginx', authenticated: false }).type).toBe('redirect');
  });

  it('sends a logged-in user who opens /login to the home page', () => {
    expect(decideAccess({ path: '/login?next=%2Fx', authenticated: true })).toEqual({
      type: 'redirect',
      destination: '/',
    });
  });

  it('lets a logged-in user continue to a protected route', () => {
    expect(decideAccess({ path: '/review', authenticated: true })).toEqual({ type: 'continue' });
  });

  it('lets /api/keepalive through for a visitor and for a logged-in user', () => {
    expect(decideAccess({ path: '/api/keepalive', authenticated: false })).toEqual({
      type: 'continue',
    });
    expect(decideAccess({ path: '/api/keepalive?x=1', authenticated: true })).toEqual({
      type: 'continue',
    });
  });

  it('keeps /api/keepaliveX protected', () => {
    expect(decideAccess({ path: '/api/keepaliveX', authenticated: false }).type).toBe(
      'unauthorized',
    );
  });
});

describe('SPEC-021 CA-2 — API routes without a session', () => {
  it.each(['/api/review/sync', '/api/review/snapshot', '/api/review/snapshot?x=1', '/api'])(
    'answers unauthorized for %s instead of redirecting',
    (path) => {
      expect(decideAccess({ path, authenticated: false })).toEqual({ type: 'unauthorized' });
    },
  );

  it('lets a logged-in user reach /api/review/sync', () => {
    expect(decideAccess({ path: '/api/review/sync', authenticated: true })).toEqual({
      type: 'continue',
    });
  });

  it('still lets /api/keepalive through without a session', () => {
    expect(decideAccess({ path: '/api/keepalive', authenticated: false })).toEqual({
      type: 'continue',
    });
  });

  it('still redirects a page without a session to the login', () => {
    expect(decideAccess({ path: '/review', authenticated: false })).toEqual({
      type: 'redirect',
      destination: '/login?next=%2Freview',
    });
  });

  it('does not treat a page that only starts with "api" as an API route', () => {
    expect(decideAccess({ path: '/apiary', authenticated: false }).type).toBe('redirect');
  });
});

describe('SPEC-021 § 11.6 — auth server unavailable', () => {
  it.each(['/api/auth/logout', '/api/review/sync', '/api/review/snapshot'])(
    'answers unavailable for %s, never unauthorized',
    (path) => {
      expect(decideAccess({ path, authenticated: false, authUnavailable: true })).toEqual({
        type: 'unavailable',
      });
    },
  );

  it('keeps unauthorized for an API route when the session is just missing or expired', () => {
    expect(
      decideAccess({ path: '/api/auth/logout', authenticated: false, authUnavailable: false }),
    ).toEqual({ type: 'unauthorized' });
  });

  it('keeps the login redirect for a page', () => {
    expect(decideAccess({ path: '/review', authenticated: false, authUnavailable: true })).toEqual({
      type: 'redirect',
      destination: '/login?next=%2Freview',
    });
  });

  it('keeps /login and /api/keepalive open', () => {
    expect(decideAccess({ path: '/login', authenticated: false, authUnavailable: true })).toEqual({
      type: 'continue',
    });
    expect(
      decideAccess({ path: '/api/keepalive', authenticated: false, authUnavailable: true }),
    ).toEqual({ type: 'continue' });
  });
});
