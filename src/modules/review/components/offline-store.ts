import { z } from 'zod';
import { openDb, type KeyValueDb } from '@/shared/utils/idb';
import { OFFLINE_DB_NAME } from '@/shared/utils/offline-storage';
import {
  deserializeStoredCard,
  offlineSnapshotSchema,
  serializeStoredCard,
  type OfflineSnapshot,
} from '../actions/offline-snapshot-schema';
import {
  addPending,
  pendingForUser,
  settle,
  settleSnapshot,
  type IgnoredCounts,
  type PendingReview,
  type StoredPendingQueue,
  type SyncStatus,
} from '../domain';

// The device's side of the offline review: the downloaded snapshot and the reviews not sent yet.

const DB_VERSION = 1;
const STORE = 'review';
const SNAPSHOT_KEY = 'snapshot';
const PENDING_KEY = 'pending';

const eventSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  reviewedAt: z.date(),
  expectedLastReview: z.date().nullable(),
});

const queueSchema = z.object({ userId: z.string(), events: z.array(z.unknown()) });

/**
 * One unreadable event must not take the others with it: the queue is written back after every
 * change, so whatever is left out here is gone.
 */
function parsePending(raw: unknown): StoredPendingQueue | null {
  const queue = queueSchema.safeParse(raw);
  if (!queue.success) return null;
  const events = queue.data.events.flatMap((event) => {
    const parsed = eventSchema.safeParse(event);
    return parsed.success ? [parsed.data] : [];
  });
  if (events.length < queue.data.events.length) {
    console.warn('offline store: unreadable pending reviews were left out');
  }
  return { userId: queue.data.userId, events };
}

async function withDb<T>(run: (db: KeyValueDb) => Promise<T>): Promise<T> {
  const db = await openDb({ name: OFFLINE_DB_NAME, version: DB_VERSION, stores: [STORE] });
  try {
    return await run(db);
  } finally {
    db.close();
  }
}

/** null when nothing was downloaded or what is stored is of another version. */
export function readSnapshot(): Promise<OfflineSnapshot | null> {
  return withDb(async (db) => {
    const parsed = offlineSnapshotSchema.safeParse(await db.get(STORE, SNAPSHOT_KEY));
    return parsed.success ? parsed.data : null;
  });
}

export function writeSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  return withDb((db) => db.put(STORE, SNAPSHOT_KEY, snapshot));
}

export function readPendingEvents(userId: string): Promise<ReadonlyArray<PendingReview>> {
  return withDb(async (db) => {
    const stored = parsePending(await db.get(STORE, PENDING_KEY));
    return pendingForUser(stored, userId).events;
  });
}

/**
 * The queue as stored, with its owner and in reviewedAt order. "Sair" sends it whatever account it
 * belongs to: another account's reviews come back not_found and leave the queue (SPEC-021 Q10).
 */
export function readStoredPending(): Promise<StoredPendingQueue | null> {
  return withDb(async (db) => {
    const stored = parsePending(await db.get(STORE, PENDING_KEY));
    if (stored === null) return null;
    return { userId: stored.userId, events: pendingForUser(stored, stored.userId).events };
  });
}

/** One transaction per change, so two tabs never overwrite each other's reviews. */
async function changePending(
  userId: string,
  change: (events: ReadonlyArray<PendingReview>) => ReadonlyArray<PendingReview>,
): Promise<ReadonlyArray<PendingReview>> {
  let next: ReadonlyArray<PendingReview> = [];
  await withDb((db) =>
    db.update<unknown>(STORE, PENDING_KEY, (raw) => {
      const stored = parsePending(raw);
      // Another account's reviews are only dropped by discardOtherAccounts, which reports them.
      if (stored !== null && stored.userId !== userId) {
        throw new Error('The pending reviews belong to another account.');
      }
      next = change(pendingForUser(stored, userId).events);
      return next.length === 0 ? undefined : { userId, events: next };
    }),
  );
  return next;
}

export function addPendingEvent(
  userId: string,
  event: PendingReview,
): Promise<ReadonlyArray<PendingReview>> {
  return changePending(userId, (events) => addPending(events, event));
}

/**
 * Takes the answered reviews out of the queue and carries the answers into the snapshot, in one
 * transaction: between the two a reviewed card would come back.
 */
export async function settlePending(
  userId: string,
  results: ReadonlyArray<{ id: string; status: SyncStatus }>,
): Promise<{
  queue: ReadonlyArray<PendingReview>;
  ignored: IgnoredCounts;
  snapshot: OfflineSnapshot | null;
}> {
  let queue: ReadonlyArray<PendingReview> = [];
  let ignored: IgnoredCounts = { stale: 0, not_found: 0, removed: 0, rejected: 0 };
  let snapshot: OfflineSnapshot | null = null;
  await withDb((db) =>
    db.updateMany(STORE, [SNAPSHOT_KEY, PENDING_KEY], ([rawSnapshot, rawPending]) => {
      const stored = parsePending(rawPending);
      if (stored !== null && stored.userId !== userId) {
        throw new Error('The pending reviews belong to another account.');
      }
      const events = pendingForUser(stored, userId).events;
      ({ queue, ignored } = settle(events, results));
      const nextPending = queue.length === 0 ? undefined : { userId, events: queue };

      const parsed = offlineSnapshotSchema.safeParse(rawSnapshot);
      if (!parsed.success || parsed.data.userId !== userId) return [rawSnapshot, nextPending];
      snapshot = withResults(parsed.data, events, results);
      return [snapshot, nextPending];
    }),
  );
  return { queue, ignored, snapshot };
}

function withResults(
  snapshot: OfflineSnapshot,
  events: ReadonlyArray<PendingReview>,
  results: ReadonlyArray<{ id: string; status: SyncStatus }>,
): OfflineSnapshot {
  const { cards, newLogs } = settleSnapshot(
    snapshot.cards.map((entry) => deserializeStoredCard(entry.card)),
    events,
    results,
    snapshot.settings,
  );
  const byId = new Map(cards.map((card) => [card.id, card]));
  return {
    ...snapshot,
    todayNewLogs: [
      ...snapshot.todayNewLogs,
      ...newLogs.map((log) => ({ reviewedAt: log.reviewedAt.toISOString() })),
    ],
    cards: snapshot.cards.flatMap((entry) => {
      const card = byId.get(entry.card.id);
      return card ? [{ ...entry, card: serializeStoredCard(card) }] : [];
    }),
  };
}

/**
 * Removes the snapshot and the pending reviews of any account other than `userId` (CA-16).
 * Returns how many pending reviews were thrown away.
 */
export function discardOtherAccounts(userId: string): Promise<number> {
  return withDb(async (db) => {
    const snapshot = await db.get<{ userId?: unknown }>(STORE, SNAPSHOT_KEY);
    if (snapshot !== undefined && snapshot.userId !== userId) {
      await db.delete(STORE, SNAPSHOT_KEY);
    }
    let discarded = 0;
    await db.update<unknown>(STORE, PENDING_KEY, (raw) => {
      const stored = parsePending(raw);
      discarded = pendingForUser(stored, userId).discarded;
      return stored?.userId === userId ? stored : undefined;
    });
    return discarded;
  });
}
