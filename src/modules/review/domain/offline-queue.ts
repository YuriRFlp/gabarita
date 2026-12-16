import type { Rating, StoredCard } from './card-types';
import { sortPending, type PendingReview, type SyncStatus } from './offline';

export const SYNC_BATCH_SIZE = 200;

export type IgnoredStatus = 'stale' | 'not_found' | 'removed' | 'rejected';
export type IgnoredCounts = Readonly<Record<IgnoredStatus, number>>;

/** Pending reviews as stored on the device, tagged with the account that made them. */
export type StoredPendingQueue = { userId: string; events: ReadonlyArray<PendingReview> };

/**
 * The event for a rating given offline (CA-7). `card` is the replayed one, so its lastReview is the
 * snapshot's or, after an earlier pending review of the same card, that review's instant.
 */
export function pendingReviewFor(
  card: StoredCard,
  event: { id: string; rating: Rating; reviewedAt: Date },
): PendingReview {
  return { ...event, cardId: card.id, expectedLastReview: card.fsrs.lastReview };
}

/** Adds an event keeping reviewedAt order; an id already queued is not added twice. */
export function addPending(
  queue: ReadonlyArray<PendingReview>,
  event: PendingReview,
): ReadonlyArray<PendingReview> {
  if (queue.some((queued) => queued.id === event.id)) return sortPending(queue);
  return sortPending([...queue, event]);
}

/** The queue of the signed-in account; another account's events are discarded (Q4, CA-16). */
export function pendingForUser(
  stored: StoredPendingQueue | null,
  userId: string,
): { events: ReadonlyArray<PendingReview>; discarded: number } {
  if (stored === null) return { events: [], discarded: 0 };
  if (stored.userId !== userId) return { events: [], discarded: stored.events.length };
  return { events: sortPending(stored.events), discarded: 0 };
}

/** Batches of at most SYNC_BATCH_SIZE, in reviewedAt order (CA-11). */
export function syncBatches(
  queue: ReadonlyArray<PendingReview>,
  size = SYNC_BATCH_SIZE,
): ReadonlyArray<ReadonlyArray<PendingReview>> {
  const ordered = sortPending(queue);
  const batches: Array<ReadonlyArray<PendingReview>> = [];
  for (let start = 0; start < ordered.length; start += size) {
    batches.push(ordered.slice(start, start + size));
  }
  return batches;
}

/**
 * Every status is final, so an event with a result leaves the queue; one without a result (network
 * failure, 401) stays to be sent again.
 */
export function settle(
  queue: ReadonlyArray<PendingReview>,
  results: ReadonlyArray<{ id: string; status: SyncStatus }>,
): { queue: ReadonlyArray<PendingReview>; ignored: IgnoredCounts } {
  const queuedIds = new Set(queue.map((event) => event.id));
  const settled = new Set<string>();
  const ignored = { stale: 0, not_found: 0, removed: 0, rejected: 0 };
  for (const { id, status } of results) {
    if (!queuedIds.has(id) || settled.has(id)) continue;
    settled.add(id);
    if (status !== 'applied' && status !== 'already_applied') ignored[status] += 1;
  }
  return { queue: sortPending(queue.filter((event) => !settled.has(event.id))), ignored };
}
