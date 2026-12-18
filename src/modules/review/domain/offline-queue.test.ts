import { describe, expect, it } from 'vitest';
import type { StoredCard } from './card-types';
import { replayPendingReviews, type PendingReview } from './offline';
import {
  SYNC_BATCH_SIZE,
  addPending,
  pendingForUser,
  pendingReviewFor,
  settle,
  syncBatches,
} from './offline-queue';

const NOW = new Date('2026-12-15T12:00:00Z');
const MINUTE_MS = 60_000;
const SETTINGS = { desiredRetention: 0.9, examDate: null };
const SNAPSHOT_LAST_REVIEW = new Date('2026-12-05T12:00:00Z');

function minutesFromNow(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * MINUTE_MS);
}

function event(id: string, minutes: number): PendingReview {
  return {
    id,
    cardId: 'card',
    rating: 3,
    reviewedAt: minutesFromNow(minutes),
    expectedLastReview: null,
  };
}

function card(lastReview: Date | null): StoredCard {
  return {
    id: 'card',
    type: 'concept',
    questionId: null,
    subtopicId: 'subtopic',
    suspended: false,
    createdAt: new Date('2026-12-01T12:00:00Z'),
    question: null,
    fsrs: {
      due: NOW,
      stability: 10,
      difficulty: 5,
      elapsedDays: 10,
      scheduledDays: 10,
      learningSteps: 0,
      reps: 3,
      lapses: 0,
      state: 2,
      lastReview,
    },
  };
}

function ids(events: ReadonlyArray<PendingReview>): string[] {
  return events.map((entry) => entry.id);
}

describe('addPending — CA-7', () => {
  it('adds an event and keeps the queue in reviewedAt order', () => {
    expect(ids(addPending([event('late', 10)], event('early', 1)))).toEqual(['early', 'late']);
  });

  it('does not add the same id twice', () => {
    expect(ids(addPending([event('e1', 1)], event('e1', 1)))).toEqual(['e1']);
  });

  it('does not change the queue it receives', () => {
    const queue = [event('e1', 1)];

    addPending(queue, event('e2', 2));

    expect(ids(queue)).toEqual(['e1']);
  });
});

describe('pendingReviewFor — CA-7', () => {
  it("takes expectedLastReview from the snapshot card's lastReview", () => {
    const pending = pendingReviewFor(card(SNAPSHOT_LAST_REVIEW), {
      id: 'e1',
      rating: 3,
      reviewedAt: NOW,
    });

    expect(pending).toEqual({
      id: 'e1',
      cardId: 'card',
      rating: 3,
      reviewedAt: NOW,
      expectedLastReview: SNAPSHOT_LAST_REVIEW,
    });
  });

  it('takes null for a card never reviewed', () => {
    const pending = pendingReviewFor(card(null), { id: 'e1', rating: 1, reviewedAt: NOW });

    expect(pending.expectedLastReview).toBeNull();
  });

  it('takes the instant of the previous pending review of the same card after replay', () => {
    const first = pendingReviewFor(card(SNAPSHOT_LAST_REVIEW), {
      id: 'e1',
      rating: 1,
      reviewedAt: NOW,
    });
    const [replayed] = replayPendingReviews([card(SNAPSHOT_LAST_REVIEW)], [first], SETTINGS).cards;
    if (replayed === undefined) throw new Error('replayed card missing');

    const second = pendingReviewFor(replayed, {
      id: 'e2',
      rating: 3,
      reviewedAt: minutesFromNow(10),
    });

    expect(second.expectedLastReview).toEqual(NOW);
  });
});

describe('pendingForUser — CA-7, CA-16', () => {
  it('returns the events of the same user in reviewedAt order', () => {
    const stored = { userId: 'user-a', events: [event('b', 2), event('a', 1)] };

    const result = pendingForUser(stored, 'user-a');

    expect(ids(result.events)).toEqual(['a', 'b']);
    expect(result.discarded).toBe(0);
  });

  it('discards the events of another user and counts them', () => {
    const stored = { userId: 'user-a', events: [event('a', 1), event('b', 2)] };

    expect(pendingForUser(stored, 'user-b')).toEqual({ events: [], discarded: 2 });
  });

  it('returns an empty queue when nothing is stored', () => {
    expect(pendingForUser(null, 'user-a')).toEqual({ events: [], discarded: 0 });
  });
});

describe('settle — CA-7', () => {
  const queue = [event('applied', 1), event('again', 2), event('stale', 3), event('no-answer', 4)];

  it('removes the events that came back with a final status', () => {
    const result = settle(queue, [
      { id: 'applied', status: 'applied' },
      { id: 'again', status: 'already_applied' },
      { id: 'stale', status: 'stale' },
    ]);

    expect(ids(result.queue)).toEqual(['no-answer']);
  });

  it('keeps every event when no result came back (network failure or 401)', () => {
    expect(ids(settle(queue, []).queue)).toEqual(ids(queue));
  });

  it('counts the ignored reviews by status, leaving out applied and already_applied', () => {
    const result = settle(
      [event('a', 1), event('b', 2), event('c', 3), event('d', 4), event('e', 5), event('f', 6)],
      [
        { id: 'a', status: 'stale' },
        { id: 'b', status: 'stale' },
        { id: 'c', status: 'removed' },
        { id: 'd', status: 'rejected' },
        { id: 'e', status: 'not_found' },
        { id: 'f', status: 'already_applied' },
      ],
    );

    expect(result.ignored).toEqual({ stale: 2, removed: 1, rejected: 1, not_found: 1 });
    expect(result.queue).toEqual([]);
  });

  it('ignores results for events not in the queue and repeated results', () => {
    const result = settle(
      [event('a', 1)],
      [
        { id: 'a', status: 'stale' },
        { id: 'a', status: 'stale' },
        { id: 'unknown', status: 'rejected' },
      ],
    );

    expect(result.ignored).toEqual({ stale: 1, removed: 0, rejected: 0, not_found: 0 });
  });
});

describe('syncBatches — CA-11', () => {
  it(`splits more than ${SYNC_BATCH_SIZE} events into batches in reviewedAt order`, () => {
    const events = Array.from({ length: SYNC_BATCH_SIZE + 1 }, (_, index) =>
      event(`e${String(index).padStart(3, '0')}`, SYNC_BATCH_SIZE - index),
    );

    const batches = syncBatches(events);

    expect(batches.map((batch) => batch.length)).toEqual([SYNC_BATCH_SIZE, 1]);
    expect(batches[0]?.[0]?.id).toBe(`e${SYNC_BATCH_SIZE}`);
    expect(batches[1]?.[0]?.id).toBe('e000');
  });

  it('returns no batch for an empty queue', () => {
    expect(syncBatches([])).toEqual([]);
  });
});
