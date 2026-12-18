import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCard, readLogsOf } from '#factories/cards';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { GET } from '../snapshot/route';
import { POST } from './route';

const context = vi.hoisted(() => ({ store: undefined as CookieStore | undefined }));

vi.mock('next/headers', () => ({ cookies: async () => context.store }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const admin = createAdminClient();
let user: TestUser;
let signedIn: CookieStore;

const ORIGIN = 'http://localhost:3000';

beforeAll(async () => {
  user = await createUser(admin);
  signedIn = createCookieStore();
  await signInIntoStore(signedIn, user);
});

afterAll(async () => {
  await deleteUser(admin, user.id);
});

beforeEach(async () => {
  context.store = copyCookieStore(signedIn);
  const { error } = await admin.from('cards').delete().eq('user_id', user.id);
  if (error) throw error;
});

async function eventFor(cardId: string) {
  const { data, error } = await admin.from('cards').select('last_review').eq('id', cardId).single();
  if (error) throw error;
  return {
    id: crypto.randomUUID(),
    cardId,
    rating: 3,
    reviewedAt: new Date(Date.now() - 60_000).toISOString(),
    expectedLastReview: data.last_review && new Date(data.last_review).toISOString(),
  };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/review/sync`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

describe('SPEC-021 CA-3 — POST /api/review/sync against the local Supabase', () => {
  it('answers 403 for another origin and writes nothing', async () => {
    const event = await eventFor(await createCard(admin, user.id, {}));

    const response = await POST(post({ events: [event] }, { origin: 'https://evil.example' }));

    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });

  it('answers 415 without application/json and writes nothing', async () => {
    const event = await eventFor(await createCard(admin, user.id, {}));

    const response = await POST(post({ events: [event] }, { 'content-type': 'text/plain' }));

    expect(response.status).toBe(415);
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });
});

describe('SPEC-021 CA-2, CA-9 and CA-11 — session, write and validation', () => {
  it('answers 401 without a session and writes nothing', async () => {
    const event = await eventFor(await createCard(admin, user.id, {}));
    context.store = createCookieStore();

    const response = await POST(post({ events: [event] }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthenticated' });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });

  it('answers 400 for an invalid batch and writes nothing', async () => {
    const event = await eventFor(await createCard(admin, user.id, {}));

    const response = await POST(post({ events: [{ ...event, rating: 5 }] }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid' });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });

  it('applies the batch with the session of the cookie and answers with no-store', async () => {
    const event = await eventFor(await createCard(admin, user.id, {}));

    const response = await POST(post({ events: [event] }));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ results: [{ id: event.id, status: 'applied' }] });
    expect((await readLogsOf(admin, user.id)).map((log) => log.id)).toEqual([event.id]);
  });
});

describe('SPEC-021 CA-2 — GET /api/review/snapshot against the local Supabase', () => {
  it('answers 401 without a session', async () => {
    context.store = createCookieStore();

    const response = await GET();

    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('answers the snapshot of the user of the cookie with no-store', async () => {
    const cardId = await createCard(admin, user.id, {});

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body).toMatchObject({ version: 2, userId: user.id });
    expect(body.cards.map((entry: { card: { id: string } }) => entry.card.id)).toEqual([cardId]);
  });
});
