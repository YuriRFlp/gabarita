import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: { id: 'user-1' } as { id: string } | null }));
const createSupabaseServerClient = vi.hoisted(() => vi.fn());
const getOfflineSnapshot = vi.hoisted(() => vi.fn());

vi.mock('@/shared/supabase', () => ({ createSupabaseServerClient }));
vi.mock('@/modules/review', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/review')>()),
  getOfflineSnapshot,
}));

import { OFFLINE_SNAPSHOT_VERSION } from '@/modules/review';
import { GET } from './route';

beforeEach(() => {
  vi.resetAllMocks();
  auth.user = { id: 'user-1' };
  createSupabaseServerClient.mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: auth.user } }) },
  }));
});

describe('SPEC-021 — GET /api/review/snapshot', () => {
  it('answers 401 with no-store without a session, without reading the snapshot', async () => {
    auth.user = null;

    const response = await GET();

    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unauthenticated' });
    expect(getOfflineSnapshot).not.toHaveBeenCalled();
  });

  it('answers the snapshot of the user of the session with no-store', async () => {
    getOfflineSnapshot.mockResolvedValue({
      ok: true,
      value: { version: OFFLINE_SNAPSHOT_VERSION, cards: [] },
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ version: OFFLINE_SNAPSHOT_VERSION, cards: [] });
    expect(getOfflineSnapshot).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.any(Date));
  });

  it('answers 503 with no-store and no detail when the read fails', async () => {
    getOfflineSnapshot.mockResolvedValue({ ok: false, error: 'load_failed' });

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unavailable' });
  });
});
