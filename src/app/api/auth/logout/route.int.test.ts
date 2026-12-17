import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { GET } from '../../review/snapshot/route';
import { POST } from './route';

const context = vi.hoisted(() => ({ store: undefined as CookieStore | undefined }));

vi.mock('next/headers', () => ({ cookies: async () => context.store }));

const admin = createAdminClient();
let user: TestUser;
let signedIn: CookieStore;

const ORIGIN = 'http://localhost:3000';

function post(headers: Record<string, string> = { origin: ORIGIN }): Request {
  return new Request(`${ORIGIN}/api/auth/logout`, { method: 'POST', headers });
}

function sessionCookies(store: CookieStore) {
  return store.getAll().filter((cookie) => cookie.name.startsWith('sb-') && cookie.value !== '');
}

beforeAll(async () => {
  user = await createUser(admin);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await deleteUser(admin, user.id);
});

// Each case signs in again: a logout revokes the session for every copy of its cookies.
beforeEach(async () => {
  signedIn = createCookieStore();
  await signInIntoStore(signedIn, user);
  context.store = copyCookieStore(signedIn);
});

describe('SPEC-021 CA-37 — POST /api/auth/logout against the local Supabase', () => {
  it('answers 403 for another origin and keeps the session', async () => {
    const response = await POST(post({ origin: 'https://evil.example' }));

    expect(response.status).toBe(403);
    context.store = copyCookieStore(signedIn);
    expect((await GET()).status).toBe(200);
  });

  it('ends the session: 204, cookies removed, and the same cookies get 401 afterwards', async () => {
    expect(sessionCookies(context.store!)).not.toHaveLength(0);

    const response = await POST(post());

    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(sessionCookies(context.store!)).toHaveLength(0);

    context.store = copyCookieStore(signedIn);
    expect((await GET()).status).toBe(401);
  });

  it('answers 503 with no-store when the auth server cannot end the session', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/auth/v1/logout')) return Promise.reject(new TypeError('fetch failed'));
      return realFetch(input, init);
    });

    const response = await POST(post());

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    // auth-js drops the local session before asking the server to revoke it (CA-37); this fails
    // if a library upgrade changes that.
    expect(sessionCookies(context.store!)).toHaveLength(0);
  });
});
