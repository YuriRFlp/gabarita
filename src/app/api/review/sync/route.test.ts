import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: { id: 'user-1' } as { id: string } | null }));
const createSupabaseServerClient = vi.hoisted(() => vi.fn());
const syncReviewEvents = vi.hoisted(() => vi.fn());

vi.mock('@/shared/supabase', () => ({ createSupabaseServerClient }));
vi.mock('@/modules/review', () => ({ syncReviewEvents }));

import { POST } from './route';

const BODY = { events: [{ id: 'e1', statement: 'Enunciado pessoal fictício' }] };

function post(headers: Record<string, string>, body: string = JSON.stringify(BODY)): Request {
  return new Request('http://localhost:3000/api/review/sync', { method: 'POST', headers, body });
}

const SAME_ORIGIN = { origin: 'http://localhost:3000', 'content-type': 'application/json' };

beforeEach(() => {
  vi.resetAllMocks();
  auth.user = { id: 'user-1' };
  createSupabaseServerClient.mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: auth.user } }) },
  }));
  syncReviewEvents.mockResolvedValue({
    ok: true,
    value: { results: [{ id: 'e1', status: 'applied' }] },
  });
});

async function expectNoStore(response: Response, status: number, body: unknown) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual(body);
}

describe('SPEC-021 CA-3 — POST /api/review/sync, origin and type', () => {
  it.each([
    ['another site', { ...SAME_ORIGIN, origin: 'https://evil.example' }],
    ['another port', { ...SAME_ORIGIN, origin: 'http://localhost:4000' }],
    ['no Origin', { 'content-type': 'application/json' }],
    ['an Origin that is not a URL', { ...SAME_ORIGIN, origin: 'null' }],
  ])('answers 403 for %s, without reading the session or writing', async (_case, headers) => {
    await expectNoStore(await POST(post(headers)), 403, { error: 'forbidden' });
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(syncReviewEvents).not.toHaveBeenCalled();
  });

  it('compares the Origin with the forwarded host behind the platform proxy', async () => {
    const headers = {
      ...SAME_ORIGIN,
      origin: 'https://gabarita.example',
      'x-forwarded-host': 'gabarita.example',
    };
    expect((await POST(post(headers))).status).toBe(200);
  });

  it.each([
    ['no Content-Type', { origin: SAME_ORIGIN.origin }],
    ['text/plain', { ...SAME_ORIGIN, 'content-type': 'text/plain' }],
    ['a form', { ...SAME_ORIGIN, 'content-type': 'application/x-www-form-urlencoded' }],
  ])('answers 415 for %s, without writing', async (_case, headers) => {
    await expectNoStore(await POST(post(headers)), 415, { error: 'unsupported_media_type' });
    expect(syncReviewEvents).not.toHaveBeenCalled();
  });

  it('accepts application/json with a charset', async () => {
    const headers = { ...SAME_ORIGIN, 'content-type': 'Application/JSON; charset=utf-8' };
    expect((await POST(post(headers))).status).toBe(200);
  });
});

describe('SPEC-021 CA-2 and CA-11 — POST /api/review/sync, session and body', () => {
  it('answers 401 without a session, without syncing', async () => {
    auth.user = null;
    await expectNoStore(await POST(post(SAME_ORIGIN)), 401, { error: 'unauthenticated' });
    expect(syncReviewEvents).not.toHaveBeenCalled();
  });

  it('answers 400 for a body that is not JSON, without syncing', async () => {
    await expectNoStore(await POST(post(SAME_ORIGIN, '{events:')), 400, { error: 'invalid' });
    expect(syncReviewEvents).not.toHaveBeenCalled();
  });

  it('answers 400 when the batch is invalid', async () => {
    syncReviewEvents.mockResolvedValue({ ok: false, error: 'invalid' });
    await expectNoStore(await POST(post(SAME_ORIGIN)), 400, { error: 'invalid' });
  });

  it('answers 503 without detail when reading or writing fails', async () => {
    syncReviewEvents.mockResolvedValue({ ok: false, error: 'unavailable' });
    await expectNoStore(await POST(post(SAME_ORIGIN)), 503, { error: 'unavailable' });
  });

  it('passes the user of the session and the parsed body, and answers the results', async () => {
    await expectNoStore(await POST(post(SAME_ORIGIN)), 200, {
      results: [{ id: 'e1', status: 'applied' }],
    });
    expect(syncReviewEvents).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      BODY,
      expect.any(Date),
    );
  });

  it('logs nothing of the request', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    syncReviewEvents.mockResolvedValue({ ok: false, error: 'unavailable' });

    await POST(post(SAME_ORIGIN));
    await POST(post({ ...SAME_ORIGIN, origin: 'https://evil.example' }));

    expect(error).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
