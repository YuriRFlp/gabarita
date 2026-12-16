import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeSnapshot, cardId } from '#factories/offline-snapshot';
import type { PendingReview } from '../domain';
import { fetchSnapshot, sendEvents } from './sync-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

function events(count: number): PendingReview[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `e${String(index).padStart(3, '0')}`,
    cardId: cardId(1),
    rating: 3,
    reviewedAt: new Date(Date.UTC(2026, 11, 15, 0, 0, index)),
    expectedLastReview: null,
  }));
}

type Body = { events: Array<{ id: string; reviewedAt: string }> };

function applyAll(_url: string, init: RequestInit): Response {
  const body = JSON.parse(String(init.body)) as Body;
  return Response.json({ results: body.events.map(({ id }) => ({ id, status: 'applied' })) });
}

describe('sendEvents (CA-11)', () => {
  it('posts JSON with ISO instants in batches of 200', async () => {
    const fetcher = vi.fn(async (url: string, init: RequestInit) => applyAll(url, init));
    vi.stubGlobal('fetch', fetcher);

    const sent = await sendEvents(events(201).reverse());

    expect(sent.failure).toBeNull();
    expect(sent.results).toHaveLength(201);
    const bodies = fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Body);
    expect(bodies.map((body) => body.events.length)).toEqual([200, 1]);
    expect(bodies[0]?.events[0]).toMatchObject({
      id: 'e000',
      reviewedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it.each([
    [401, 'unauthenticated'],
    [503, 'unavailable'],
  ])('reports %i as %s and keeps the results of earlier batches', async (status, failure) => {
    let call = 0;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) =>
      (call += 1) === 1 ? applyAll(url, init) : Response.json({}, { status }),
    );

    const sent = await sendEvents(events(201));

    expect(sent.failure).toBe(failure);
    expect(sent.results).toHaveLength(200);
  });

  it.each([
    ['a network error', async () => Promise.reject(new TypeError('offline'))],
    ['an unexpected body', async () => Response.json({ nope: true })],
  ])('reports %s as unavailable', async (_case, fetcher) => {
    vi.stubGlobal('fetch', fetcher);

    expect(await sendEvents(events(1))).toEqual({ results: [], failure: 'unavailable' });
  });
});

describe('fetchSnapshot', () => {
  it('returns the validated snapshot', async () => {
    vi.stubGlobal('fetch', async () => Response.json(makeSnapshot(1)));

    expect(await fetchSnapshot()).toMatchObject({ ok: true, snapshot: { version: 1 } });
  });

  it.each([
    [async () => Response.json({ error: 'unauthenticated' }, { status: 401 }), 'unauthenticated'],
    [async () => Response.json({ error: 'unavailable' }, { status: 503 }), 'unavailable'],
    [async () => Response.json({ version: 1 }), 'unavailable'],
    [async () => Promise.reject(new TypeError('offline')), 'unavailable'],
  ])('refuses a bad answer', async (fetcher, reason) => {
    vi.stubGlobal('fetch', fetcher);

    expect(await fetchSnapshot()).toEqual({ ok: false, reason });
  });
});
