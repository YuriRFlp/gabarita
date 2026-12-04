import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const createClient = vi.fn<(...args: unknown[]) => { rpc: typeof rpc }>(() => ({ rpc }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClient(...args),
}));

import { GET } from './route';

const SECRET = 'segredo-de-teste';
const call = (authorization?: string) =>
  GET(
    new Request('http://localhost/api/keepalive', {
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  rpc.mockReset();
  createClient.mockClear();
  vi.stubEnv('CRON_SECRET', SECRET);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
});
afterEach(() => vi.unstubAllEnvs());

describe('CA-14 — GET /api/keepalive', () => {
  it.each([[undefined], ['Bearer errado'], [SECRET]])(
    'answers 401 without querying the database for %s',
    async (header) => {
      expect((await call(header)).status).toBe(401);
      expect(createClient).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it('answers 401 when CRON_SECRET is empty, even with an empty bearer', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('answers 401 when CRON_SECRET is undefined', async () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect((await call('Bearer undefined')).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('calls rpc("keepalive") with the publishable key and answers 200 { ok: true }', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('keepalive');
    expect(createClient.mock.calls[0]?.[1]).toBe('sb_publishable_test');
  });

  it('answers 503 { ok: false } without detail when the database fails', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'conexão recusada em db.interno' } });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ ok: false });
    expect(text).not.toContain('interno');
  });

  it('answers 503 when the client throws', async () => {
    rpc.mockRejectedValue(new Error('boom'));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
  });

  it('does not log the secret', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    await call(`Bearer ${SECRET}`);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
