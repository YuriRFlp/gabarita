import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const SECRET = 'int-test-cron-secret';

function request(authorization?: string): Request {
  const headers: Record<string, string> = authorization === undefined ? {} : { authorization };
  return new Request('http://localhost/api/keepalive', { headers });
}

describe('CA-14 — keepalive route against the local Supabase', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('answers 200 with ok true after running keepalive() on the real database', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);

    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('answers 401 without the authorization header', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);

    const response = await GET(request());

    expect(response.status).toBe(401);
  });

  it('answers 401 with the wrong secret', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);

    const response = await GET(request('Bearer wrong'));

    expect(response.status).toBe(401);
  });

  it('answers 401 when CRON_SECRET is undefined, even with an empty bearer', async () => {
    vi.stubEnv('CRON_SECRET', undefined);

    const response = await GET(request('Bearer undefined'));

    expect(response.status).toBe(401);
  });
});
