import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeIdb, type FakeIdb } from '#factories/fake-idb';
import { OTHER_USER_ID, USER_ID, cardId, makeSnapshot } from '#factories/offline-snapshot';
import { openDb } from '@/shared/utils/idb';
import { CLEARING_MARK_KEY } from '@/shared/utils/offline-storage';
import type { PendingReview, SyncStatus } from '../domain';
import { addPendingEvent, readStoredPending, writeSnapshot } from './offline-store';
import { LOGOUT_SYNC_TIMEOUT_MS, sendBeforeLogout, unsentReviewsWarning } from './unsent-reviews';

let idb: FakeIdb;

beforeEach(() => {
  idb = createFakeIdb();
  vi.stubGlobal('indexedDB', idb);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function event(index: number): PendingReview {
  return {
    id: `e${String(index).padStart(3, '0')}`,
    cardId: cardId(1),
    rating: 3,
    reviewedAt: new Date(Date.UTC(2026, 11, 15, 12, 0, index)),
    expectedLastReview: null,
  };
}

async function storePending(count: number, userId = USER_ID) {
  // One write for the whole queue: adding 250 reviews one by one takes seconds on a busy machine.
  const events = Array.from({ length: count }, (_, index) => event(index));
  const db = await openDb({ name: 'gabarita', version: 1, stores: ['review'] });
  await db.put('review', 'pending', { userId, events });
  db.close();
}

async function storedCount(): Promise<number> {
  return (await readStoredPending())?.events.length ?? 0;
}

type Body = { events: Array<{ id: string }> };

function answer(init: RequestInit, status: (id: string) => SyncStatus = () => 'applied') {
  const body = JSON.parse(String(init.body)) as Body;
  return Response.json({ results: body.events.map(({ id }) => ({ id, status: status(id) })) });
}

function stubFetch(handler: (init: RequestInit, call: number) => Promise<Response> | Response) {
  let call = 0;
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => handler(init, (call += 1)));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

describe('sendBeforeLogout (SPEC-021 § 10)', () => {
  it('sends nothing when there is no stored queue (CA-20)', async () => {
    const fetcher = stubFetch((init) => answer(init));
    const onSending = vi.fn();

    expect(await sendBeforeLogout({ onSending })).toBeNull();

    expect(fetcher).not.toHaveBeenCalled();
    expect(onSending).not.toHaveBeenCalled();
  });

  it('reads an unreadable queue as nothing to lose, without a request (CA-20)', async () => {
    const db = await openDb({ name: 'gabarita', version: 1, stores: ['review'] });
    await db.put('review', 'pending', { userId: USER_ID, events: 'nope' });
    const fetcher = stubFetch((init) => answer(init));

    expect(await sendBeforeLogout()).toBeNull();

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never rejects: an IndexedDB that cannot open is nothing to lose (CA-20, CA-28)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('private mode', 'InvalidStateError');
      },
    });
    const fetcher = stubFetch((init) => answer(init));

    expect(await sendBeforeLogout()).toBeNull();

    expect(fetcher).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('sends the pending reviews in one POST and has nothing left when all are applied (CA-21)', async () => {
    await writeSnapshot(makeSnapshot(1));
    await storePending(3);
    const fetcher = stubFetch((init) => answer(init));
    const onSending = vi.fn();

    expect(await sendBeforeLogout({ onSending })).toBeNull();

    expect(onSending).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetcher.mock.calls[0]?.[1].body)) as Body;
    expect(sent.events.map(({ id }) => id)).toEqual(['e000', 'e001', 'e002']);
    expect(await storedCount()).toBe(0);
  });

  it.each([
    ['a 503', () => Response.json({ error: 'unavailable' }, { status: 503 })],
    ['a dropped connection', () => Promise.reject(new TypeError('offline'))],
  ])('counts what %s left in the queue as unavailable (CA-22)', async (_case, failing) => {
    await storePending(2);
    stubFetch(failing);

    expect(await sendBeforeLogout()).toEqual({ count: 2, reason: 'unavailable' });

    expect(await storedCount()).toBe(2);
  });

  it('tells an expired session apart (CA-23)', async () => {
    await storePending(2);
    stubFetch(() => Response.json({ error: 'unauthenticated' }, { status: 401 }));

    expect(await sendBeforeLogout()).toEqual({ count: 2, reason: 'unauthenticated' });
  });

  it('takes the answered batch out and counts only the rest (CA-24)', async () => {
    await writeSnapshot(makeSnapshot(1));
    await storePending(250);
    stubFetch((init, call) =>
      call === 1 ? answer(init) : Response.json({ error: 'unavailable' }, { status: 503 }),
    );

    expect(await sendBeforeLogout()).toEqual({ count: 50, reason: 'unavailable' });

    const left = await readStoredPending();
    expect(left?.events).toHaveLength(50);
    expect(left?.events[0]?.id).toBe('e200');
  });

  it('does not count reviews with a final answer (CA-24, Q12)', async () => {
    await storePending(6);
    const statuses: SyncStatus[] = [
      'applied',
      'already_applied',
      'stale',
      'removed',
      'rejected',
      'not_found',
    ];
    stubFetch((init) => answer(init, (id) => statuses[Number(id.slice(1))] ?? 'applied'));

    expect(await sendBeforeLogout()).toBeNull();

    expect(await storedCount()).toBe(0);
  });

  it('counts from memory when the answers cannot be stored', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await storePending(250);
    stubFetch(async (init, call) => {
      if (call > 1) return Response.json({ error: 'unavailable' }, { status: 503 });
      // Another account's queue now, so storing the answers under the first owner is refused.
      const db = await openDb({ name: 'gabarita', version: 1, stores: ['review'] });
      await db.put('review', 'pending', { userId: OTHER_USER_ID, events: [] });
      db.close();
      return answer(init);
    });

    expect(await sendBeforeLogout()).toEqual({ count: 50, reason: 'unavailable' });

    expect(error).toHaveBeenCalled();
  });

  it('gives no reason for reviews added in another tab while the send went through (§ 10.6)', async () => {
    await storePending(2);
    stubFetch(async (init) => {
      await addPendingEvent(USER_ID, event(9));
      return answer(init);
    });

    expect(await sendBeforeLogout()).toEqual({ count: 1, reason: null });

    expect((await readStoredPending())?.events.map(({ id }) => id)).toEqual(['e009']);
  });

  it("sends another account's queue with the current session and drops it on not_found (CA-29, Q10)", async () => {
    await storePending(2, OTHER_USER_ID);
    const fetcher = stubFetch((init) => answer(init, () => 'not_found'));

    expect(await sendBeforeLogout()).toBeNull();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await storedCount()).toBe(0);
  });

  it('writes nothing back when another tab signed out during the send (CA-29)', async () => {
    await storePending(2);
    stubFetch((init) => {
      localStorage.setItem(CLEARING_MARK_KEY, 'another tab');
      return answer(init);
    });

    expect(await sendBeforeLogout()).toBeNull();

    expect(await storedCount()).toBe(2);
  });

  it(`aborts after ${LOGOUT_SYNC_TIMEOUT_MS} ms and counts every review without an answer (CA-25)`, async () => {
    await storePending(3);
    let signal: AbortSignal | undefined;
    let sentAt: number | undefined;
    stubFetch(
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          signal = init.signal ?? undefined;
          sentAt = Date.now();
          signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    vi.useFakeTimers();

    const result = sendBeforeLogout();
    // The deadline starts with the send, after the queue is read.
    await vi.waitFor(() => expect(sentAt).toBeDefined());
    await vi.advanceTimersByTimeAsync(sentAt! + LOGOUT_SYNC_TIMEOUT_MS - 1 - Date.now());
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    await vi.runAllTimersAsync();

    expect(await result).toEqual({ count: 3, reason: 'timeout' });
    vi.useRealTimers();
    expect(await storedCount()).toBe(3);
  });

  it('waits 10 seconds by default (Q11)', () => {
    expect(LOGOUT_SYNC_TIMEOUT_MS).toBe(10_000);
  });
});

describe('unsentReviewsWarning (SPEC-021 § 10.7)', () => {
  it('reports the sending label and builds the confirmation', async () => {
    await storePending(2);
    stubFetch(() => Response.json({ error: 'unavailable' }, { status: 503 }));
    const busy = vi.fn();

    expect(await unsentReviewsWarning({ busy })).toEqual({
      title: 'Sair sem enviar as revisões?',
      description:
        '2 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. Não foi possível enviá-las agora; cancele para tentar de novo.',
      confirmLabel: 'Sair e apagar',
      cancelLabel: 'Cancelar',
    });
    expect(busy).toHaveBeenCalledWith('Enviando revisões…');
  });

  it('has nothing to say when nothing would be lost, and never shows the sending label', async () => {
    const busy = vi.fn();

    expect(await unsentReviewsWarning({ busy })).toBeNull();

    expect(busy).not.toHaveBeenCalled();
  });
});
