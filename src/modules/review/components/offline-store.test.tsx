import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeIdb, type FakeIdb } from '#factories/fake-idb';
import { OTHER_USER_ID, USER_ID, cardId, makeSnapshot } from '#factories/offline-snapshot';
import type { PendingReview } from '../domain';
import { openDb } from '@/shared/utils/idb';
import {
  addPendingEvent,
  discardOtherAccounts,
  readPendingEvents,
  readSnapshot,
  readStoredPending,
  settlePending,
  writeSnapshot,
} from './offline-store';

let idb: FakeIdb;

beforeEach(() => {
  idb = createFakeIdb();
  vi.stubGlobal('indexedDB', idb);
});

function event(id: string, minute: number): PendingReview {
  return {
    id,
    cardId: cardId(1),
    rating: 3,
    reviewedAt: new Date(Date.UTC(2026, 11, 15, 12, minute)),
    expectedLastReview: null,
  };
}

describe('offline store', () => {
  it('gives back the stored snapshot, and null when there is none or it is of another version', async () => {
    expect(await readSnapshot()).toBeNull();

    await writeSnapshot(makeSnapshot(2));
    expect((await readSnapshot())?.cards).toHaveLength(2);

    await writeSnapshot({ ...makeSnapshot(1), version: 2 as 1 });
    expect(await readSnapshot()).toBeNull();
  });

  it('keeps the pending reviews in reviewedAt order and removes the settled ones', async () => {
    await addPendingEvent(USER_ID, event('b', 2));
    await addPendingEvent(USER_ID, event('a', 1));

    expect((await readPendingEvents(USER_ID)).map((entry) => entry.id)).toEqual(['a', 'b']);
    const { queue, ignored } = await settlePending(USER_ID, [{ id: 'a', status: 'stale' }]);

    expect(queue.map((entry) => entry.id)).toEqual(['b']);
    expect(ignored.stale).toBe(1);
    expect(await readPendingEvents(USER_ID)).toEqual(queue);
  });

  it('leaves out only the unreadable events of a stored queue, keeping the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const db = await openDb({ name: 'gabarita', version: 1, stores: ['review'] });
    await db.put('review', 'pending', {
      userId: USER_ID,
      events: [event('a', 1), { ...event('bad', 2), rating: 9 }, null],
    });

    await addPendingEvent(USER_ID, event('c', 3));

    expect((await readPendingEvents(USER_ID)).map((entry) => entry.id)).toEqual(['a', 'c']);
  });

  it("refuses to overwrite another account's reviews", async () => {
    await addPendingEvent(USER_ID, event('a', 1));

    await expect(addPendingEvent(OTHER_USER_ID, event('b', 2))).rejects.toBeDefined();

    expect(await readPendingEvents(USER_ID)).toHaveLength(1);
    expect(await readPendingEvents(OTHER_USER_ID)).toEqual([]);
  });

  it("discards another account's snapshot and pending reviews, counting them (CA-16)", async () => {
    await writeSnapshot(makeSnapshot(1));
    await addPendingEvent(USER_ID, event('a', 1));
    await addPendingEvent(USER_ID, event('b', 2));

    expect(await discardOtherAccounts(OTHER_USER_ID)).toBe(2);

    expect(await readSnapshot()).toBeNull();
    expect(idb.dump('gabarita', 'review')).toEqual({});
  });

  it('keeps what is of the signed-in account', async () => {
    await writeSnapshot(makeSnapshot(1));
    await addPendingEvent(USER_ID, event('a', 1));

    expect(await discardOtherAccounts(USER_ID)).toBe(0);

    expect(await readSnapshot()).not.toBeNull();
    expect(await readPendingEvents(USER_ID)).toHaveLength(1);
  });

  it('gives back the stored queue with its owner, of any account, in reviewedAt order (SPEC-021 Q10)', async () => {
    expect(await readStoredPending()).toBeNull();

    await addPendingEvent(OTHER_USER_ID, event('b', 2));
    await addPendingEvent(OTHER_USER_ID, event('a', 1));

    const stored = await readStoredPending();
    expect(stored?.userId).toBe(OTHER_USER_ID);
    expect(stored?.events.map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('reads an unreadable queue as none', async () => {
    const db = await openDb({ name: 'gabarita', version: 1, stores: ['review'] });
    await db.put('review', 'pending', { events: 'nope' });

    expect(await readStoredPending()).toBeNull();
  });
});
