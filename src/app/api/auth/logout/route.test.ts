import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSupabaseServerClient = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());

vi.mock('@/shared/supabase', () => ({ createSupabaseServerClient }));

import { POST } from './route';

const SAME_ORIGIN = { origin: 'http://localhost:3000' };

function post(headers: Record<string, string>): Request {
  return new Request('http://localhost:3000/api/auth/logout', { method: 'POST', headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  signOut.mockResolvedValue({ error: null });
  createSupabaseServerClient.mockImplementation(async () => ({ auth: { signOut } }));
});

describe('SPEC-021 CA-37 — POST /api/auth/logout', () => {
  it.each([
    ['another site', { origin: 'https://evil.example' }],
    ['another port', { origin: 'http://localhost:4000' }],
    ['no Origin', {}],
    ['an Origin that is not a URL', { origin: 'null' }],
  ])('answers 403 for %s, without ending the session', async (_case, headers) => {
    const response = await POST(post(headers));

    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'forbidden' });
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('ends only this device session and answers 204 with no-store', async () => {
    const response = await POST(post(SAME_ORIGIN));

    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('');
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('compares the Origin with the forwarded host behind the platform proxy', async () => {
    const headers = { origin: 'https://gabarita.example', 'x-forwarded-host': 'gabarita.example' };
    expect((await POST(post(headers))).status).toBe(204);
  });

  it('answers 503 without detail when the session could not be ended', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    signOut.mockResolvedValue({ error: { name: 'AuthRetryableFetchError', status: 0 } });

    const response = await POST(post(SAME_ORIGIN));

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(error).toHaveBeenCalled();
  });
});
