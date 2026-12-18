import { describe, expect, it } from 'vitest';
import type { FsrsCardState, FsrsState, Rating, StoredCard } from './card-types';
import {
  FUTURE_TOLERANCE_MINUTES,
  SNAPSHOT_CARD_LIMIT,
  buildOfflineReviewQueue,
  reconcileReviewEvents,
  replayPendingReviews,
  selectSnapshotCards,
  settleSnapshot,
  type PendingReview,
} from './offline';
import { scheduleReview } from './scheduling';

const NOW = new Date('2026-12-15T12:00:00Z');
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const SETTINGS = { desiredRetention: 0.9, newCardsPerDay: 20, examDate: null };
const CREATED = new Date('2026-12-01T00:00:00Z');

function at(iso: string): Date {
  return new Date(iso);
}

function minutesFromNow(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * MINUTE_MS);
}

type CardOverrides = Partial<Omit<StoredCard, 'fsrs'>> & { fsrs?: Partial<FsrsCardState> };

function makeCard(id: string, overrides: CardOverrides = {}): StoredCard {
  const { fsrs, ...rest } = overrides;
  return {
    id,
    type: 'question',
    questionId: `question-${id}`,
    subtopicId: null,
    suspended: false,
    createdAt: CREATED,
    question: { annulled: false, outdated: false },
    ...rest,
    fsrs: {
      due: NOW,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      learningSteps: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      lastReview: null,
      ...fsrs,
    },
  };
}

function reviewedCard(id: string, state: FsrsState, due: Date, lastReview = NOW): StoredCard {
  return makeCard(id, {
    fsrs: { state, due, lastReview, stability: 10, difficulty: 5, scheduledDays: 10, reps: 5 },
  });
}

function newCard(id: string, createdAt = CREATED): StoredCard {
  return makeCard(id, { createdAt });
}

function newCards(count: number): StoredCard[] {
  return Array.from({ length: count }, (_, index) =>
    newCard(
      `new-${String(index).padStart(3, '0')}`,
      new Date(Date.UTC(2026, 10, 1) + index * MINUTE_MS),
    ),
  );
}

function pending(
  id: string,
  cardId: string,
  rating: Rating,
  reviewedAt: Date,
  expectedLastReview: Date | null,
): PendingReview {
  return { id, cardId, rating, reviewedAt, expectedLastReview };
}

function ids(cards: ReadonlyArray<{ id: string }>): string[] {
  return cards.map((card) => card.id);
}

describe('selectSnapshotCards — CA-4', () => {
  function select(cards: ReadonlyArray<StoredCard>, newIntroducedToday = 5, limit?: number) {
    return selectSnapshotCards({
      cards,
      newIntroducedToday,
      newCardsPerDay: 20,
      now: NOW,
      ...(limit === undefined ? {} : { limit }),
    });
  }

  it('takes every reviewable learning and relearning card whatever its due', () => {
    const cards = [
      reviewedCard('learning-later', 1, at('2026-12-20T12:00:00Z')),
      reviewedCard('relearning-past', 3, at('2026-12-10T12:00:00Z')),
    ];

    expect(ids(select(cards))).toEqual(['relearning-past', 'learning-later']);
  });

  it('takes a review due at the last instant of tomorrow in Brasília', () => {
    expect(ids(select([reviewedCard('review', 2, at('2026-12-17T02:59:59Z'))]))).toEqual([
      'review',
    ]);
  });

  it('leaves out a review due at the first instant of the day after tomorrow in Brasília', () => {
    expect(select([reviewedCard('review', 2, at('2026-12-17T03:00:00Z'))])).toEqual([]);
  });

  it('takes an overdue review from before the Brasília day turned', () => {
    expect(ids(select([reviewedCard('overdue', 2, at('2026-12-15T02:59:59Z'))]))).toEqual([
      'overdue',
    ]);
  });

  it("takes what is left of today's new-card limit plus tomorrow's (20 − 5 + 20 = 35)", () => {
    const cards = newCards(40);

    expect(ids(select(cards))).toEqual(ids(cards.slice(0, 35)));
  });

  it("takes only tomorrow's new cards when today's limit is already used up", () => {
    expect(select(newCards(40), 25)).toHaveLength(20);
  });

  it('leaves out suspended cards and cards of outdated or annulled questions', () => {
    const due = minutesFromNow(-60);
    const cards = [
      makeCard('suspended', { suspended: true }),
      makeCard('outdated', { question: { annulled: false, outdated: true } }),
      makeCard('annulled', {
        question: { annulled: true, outdated: false },
        fsrs: { state: 2, due, lastReview: due },
      }),
      makeCard('concept', { type: 'concept', questionId: null, question: null }),
    ];

    expect(ids(select(cards))).toEqual(['concept']);
  });

  it('orders learning by due, then reviews by due, then new by createdAt, ties by id', () => {
    const due = minutesFromNow(-30);
    const cards = [
      newCard('new-b'),
      newCard('new-a'),
      reviewedCard('review-b', 2, due),
      reviewedCard('review-a', 2, due),
      reviewedCard('review-early', 2, minutesFromNow(-90)),
      reviewedCard('learning-b', 1, due),
      reviewedCard('learning-a', 3, due),
    ];

    expect(ids(select(cards))).toEqual([
      'learning-a',
      'learning-b',
      'review-early',
      'review-a',
      'review-b',
      'new-a',
      'new-b',
    ]);
  });

  it('cuts at the limit in queue order', () => {
    const learning = reviewedCard('learning', 1, minutesFromNow(5));
    const reviews = Array.from({ length: SNAPSHOT_CARD_LIMIT }, (_, index) =>
      reviewedCard(`review-${String(index).padStart(3, '0')}`, 2, minutesFromNow(-index - 1)),
    );

    const snapshot = select([...newCards(10), ...reviews, learning]);

    expect(snapshot).toHaveLength(SNAPSHOT_CARD_LIMIT);
    expect(snapshot[0]?.id).toBe('learning');
    expect(snapshot.every((card) => card.fsrs.state !== 0)).toBe(true);
  });

  it('accepts a smaller limit', () => {
    expect(select(newCards(10), 0, 3)).toHaveLength(3);
  });

  it('gives the same output for the same input in any order', () => {
    const cards = [
      ...newCards(5),
      reviewedCard('review', 2, minutesFromNow(-10)),
      reviewedCard('learning', 1, minutesFromNow(10)),
    ];

    expect(ids(select([...cards].reverse()))).toEqual(ids(select(cards)));
  });
});

describe('replayPendingReviews — CA-5', () => {
  it('applies the pending reviews of a card in reviewedAt order, as scheduleReview in sequence', () => {
    const card = newCard('card');
    const first = scheduleReview('card', card.fsrs, 1, NOW, SETTINGS);
    const second = scheduleReview('card', first.card, 3, minutesFromNow(2), SETTINGS);

    const result = replayPendingReviews(
      [card],
      [pending('e2', 'card', 3, minutesFromNow(2), NOW), pending('e1', 'card', 1, NOW, null)],
      SETTINGS,
    );

    expect(result.cards[0]?.fsrs).toEqual(second.card);
    expect(result.ignored).toEqual([]);
  });

  it("logs the state before the review: New on a new card's first Errei", () => {
    const result = replayPendingReviews(
      [newCard('card')],
      [pending('e1', 'card', 1, NOW, null)],
      SETTINGS,
    );

    expect(result.localLogs).toEqual([{ state: 0, reviewedAt: NOW }]);
    expect(result.cards[0]?.fsrs.state).toBe(1);
  });

  it('logs every chained review of the same card in order', () => {
    const result = replayPendingReviews(
      [newCard('card')],
      [pending('e2', 'card', 3, minutesFromNow(1), NOW), pending('e1', 'card', 1, NOW, null)],
      SETTINGS,
    );

    expect(result.localLogs.map((log) => log.state)).toEqual([0, 1]);
  });

  it('orders pending reviews at the same instant by id', () => {
    const card = newCard('card');
    const easy = scheduleReview('card', card.fsrs, 4, NOW, SETTINGS);
    const expected = scheduleReview('card', easy.card, 1, NOW, SETTINGS);

    const result = replayPendingReviews(
      [card],
      [pending('b', 'card', 1, NOW, NOW), pending('a', 'card', 4, NOW, null)],
      SETTINGS,
    );

    expect(result.cards[0]?.fsrs).toEqual(expected.card);
  });

  it('lists a pending review of a card outside the snapshot in ignored and changes nothing', () => {
    const card = reviewedCard('card', 2, NOW, at('2026-12-05T12:00:00Z'));

    const result = replayPendingReviews([card], [pending('e1', 'gone', 3, NOW, null)], SETTINGS);

    expect(result).toEqual({ cards: [card], localLogs: [], ignored: ['e1'] });
  });

  it('keeps the snapshot order and does not change its input', () => {
    const a = newCard('a');
    const b = newCard('b');
    const before = structuredClone(b);

    const result = replayPendingReviews([a, b], [pending('e1', 'b', 3, NOW, null)], SETTINGS);

    expect(ids(result.cards)).toEqual(['a', 'b']);
    expect(result.cards[0]).toEqual(a);
    expect(b).toEqual(before);
  });
});

describe('buildOfflineReviewQueue — CA-6', () => {
  function offlineQueue(
    cards: ReadonlyArray<StoredCard>,
    events: ReadonlyArray<PendingReview>,
    todayNewLogs: ReadonlyArray<{ reviewedAt: Date }> = [],
    now = NOW,
  ) {
    return buildOfflineReviewQueue({
      cards,
      pending: events,
      todayNewLogs,
      settings: SETTINGS,
      now,
    });
  }

  it('brings a new card rated Errei offline at 09h00 back as learning at 09h01', () => {
    const { queue } = offlineQueue(
      [newCard('card')],
      [pending('e1', 'card', 1, NOW, null)],
      [],
      minutesFromNow(1),
    );

    expect(queue.items).toEqual([{ cardId: 'card', kind: 'learning', overdue: false }]);
  });

  it('shows it before 09h01 through learn ahead when nothing else is left', () => {
    const { queue } = offlineQueue([newCard('card')], [pending('e1', 'card', 1, NOW, null)]);

    expect(queue.items.map((item) => item.cardId)).toEqual(['card']);
    expect(queue.counts).toEqual({ learning: 1, review: 0, new: 0 });
  });

  it("resets the new-card limit when the snapshot's new logs are from the previous Brasília day", () => {
    const logs = Array.from({ length: 20 }, () => ({ reviewedAt: at('2026-12-15T02:50:00Z') }));

    const { queue } = offlineQueue(newCards(25), [], logs);

    expect(queue.counts.new).toBe(20);
  });

  it('offers no new card with 15 new logs in the snapshot and 5 new cards rated offline today', () => {
    const cards = newCards(30);
    const logs = Array.from({ length: 15 }, () => ({ reviewedAt: at('2026-12-15T10:00:00Z') }));
    const offline = cards
      .slice(0, 5)
      .map((card, index) => pending(`e${index}`, card.id, 3, minutesFromNow(index - 5), null));

    const { queue } = offlineQueue(cards, offline, logs);

    expect(queue.counts.new).toBe(0);
    expect(queue.newWaiting).toBe(25);
  });

  it('returns the replayed cards and the ignored events with the queue', () => {
    const result = offlineQueue(
      [newCard('card')],
      [pending('e1', 'card', 3, NOW, null), pending('e2', 'gone', 3, NOW, null)],
    );

    expect(result.cards[0]?.fsrs.reps).toBe(1);
    expect(result.ignored).toEqual(['e2']);
    expect(result.localLogs).toHaveLength(1);
  });
});

describe('reconcileReviewEvents — CA-8', () => {
  const STORED_LAST_REVIEW = at('2026-12-05T12:00:00Z');
  const stored = reviewedCard('card', 2, at('2026-12-15T10:00:00Z'), STORED_LAST_REVIEW);

  function reconcile(
    events: ReadonlyArray<PendingReview>,
    cards: ReadonlyArray<StoredCard> = [stored],
    existing: ReadonlyArray<string> = [],
    now = NOW,
  ) {
    return reconcileReviewEvents(
      events,
      new Map(cards.map((card) => [card.id, card])),
      new Set(existing),
      now,
      SETTINGS,
    );
  }

  it('chains the events of a card in reviewedAt order even when they arrive out of order', () => {
    const first = scheduleReview('card', stored.fsrs, 1, minutesFromNow(-30), SETTINGS);
    const second = scheduleReview('card', first.card, 3, minutesFromNow(-10), SETTINGS);

    const plan = reconcile([
      pending('e2', 'card', 3, minutesFromNow(-10), minutesFromNow(-30)),
      pending('e1', 'card', 1, minutesFromNow(-30), STORED_LAST_REVIEW),
    ]);

    expect(plan.outcomes).toEqual([]);
    expect(plan.toApply).toEqual([
      { id: 'e1', cardId: 'card', expectedLastReview: STORED_LAST_REVIEW, scheduled: first },
      { id: 'e2', cardId: 'card', expectedLastReview: minutesFromNow(-30), scheduled: second },
    ]);
  });

  it('applies the first review of a never reviewed card on a null base', () => {
    const fresh = newCard('fresh');

    const plan = reconcile([pending('e1', 'fresh', 3, NOW, null)], [fresh]);

    expect(plan.toApply).toEqual([
      {
        id: 'e1',
        cardId: 'fresh',
        expectedLastReview: null,
        scheduled: scheduleReview('fresh', fresh.fsrs, 3, NOW, SETTINGS),
      },
    ]);
  });

  it('marks an event whose id is already written as already_applied', () => {
    const plan = reconcile([pending('e1', 'card', 3, NOW, STORED_LAST_REVIEW)], [stored], ['e1']);

    expect(plan).toEqual({ outcomes: [{ id: 'e1', status: 'already_applied' }], toApply: [] });
  });

  it('applies the event after one already written when the stored card reflects it', () => {
    const afterFirst = reviewedCard('card', 2, at('2026-12-20T00:00:00Z'), minutesFromNow(-30));

    const plan = reconcile(
      [
        pending('e1', 'card', 3, minutesFromNow(-30), STORED_LAST_REVIEW),
        pending('e2', 'card', 3, NOW, minutesFromNow(-30)),
      ],
      [afterFirst],
      ['e1'],
    );

    expect(plan.outcomes).toEqual([{ id: 'e1', status: 'already_applied' }]);
    expect(plan.toApply.map((event) => event.id)).toEqual(['e2']);
  });

  it('marks an event of a missing card (nonexistent or of another user) as not_found', () => {
    expect(reconcile([pending('e1', 'other', 3, NOW, null)]).outcomes).toEqual([
      { id: 'e1', status: 'not_found' },
    ]);
  });

  it('marks an event of a card that left the review as removed', () => {
    const outdated = { ...stored, question: { annulled: false, outdated: true } };

    const plan = reconcile([pending('e1', 'card', 3, NOW, STORED_LAST_REVIEW)], [outdated]);

    expect(plan.outcomes).toEqual([{ id: 'e1', status: 'removed' }]);
  });

  it(`accepts reviewedAt exactly ${FUTURE_TOLERANCE_MINUTES} minutes after now`, () => {
    const reviewedAt = minutesFromNow(FUTURE_TOLERANCE_MINUTES);

    const plan = reconcile([pending('e1', 'card', 3, reviewedAt, STORED_LAST_REVIEW)]);

    expect(plan.toApply.map((event) => event.id)).toEqual(['e1']);
  });

  it(`rejects reviewedAt more than ${FUTURE_TOLERANCE_MINUTES} minutes after now (clock ahead)`, () => {
    const ahead = new Date(minutesFromNow(FUTURE_TOLERANCE_MINUTES).getTime() + 1);

    const plan = reconcile([pending('e1', 'card', 3, ahead, STORED_LAST_REVIEW)]);

    expect(plan.outcomes).toEqual([{ id: 'e1', status: 'rejected' }]);
  });

  it('rejects reviewedAt not after expectedLastReview', () => {
    const plan = reconcile([pending('e1', 'card', 3, STORED_LAST_REVIEW, STORED_LAST_REVIEW)]);

    expect(plan.outcomes).toEqual([{ id: 'e1', status: 'rejected' }]);
  });

  it('accepts a reviewedAt days old when it is after its base (no lower bound, Q9)', () => {
    const reviewedAt = new Date(STORED_LAST_REVIEW.getTime() + DAY_MS);

    const plan = reconcile([pending('e1', 'card', 3, reviewedAt, STORED_LAST_REVIEW)]);

    expect(plan.toApply).toHaveLength(1);
  });

  it('marks as stale a base that differs from the stored lastReview by one millisecond', () => {
    const base = new Date(STORED_LAST_REVIEW.getTime() + 1);

    expect(reconcile([pending('e1', 'card', 3, NOW, base)]).outcomes).toEqual([
      { id: 'e1', status: 'stale' },
    ]);
  });

  it('marks as stale a null base on a card already reviewed', () => {
    expect(reconcile([pending('e1', 'card', 3, NOW, null)]).outcomes).toEqual([
      { id: 'e1', status: 'stale' },
    ]);
  });

  it('marks the events after a stale one on the same card as stale too', () => {
    const plan = reconcile([
      pending('e1', 'card', 3, minutesFromNow(-30), at('2026-12-01T00:00:00Z')),
      pending('e2', 'card', 3, NOW, minutesFromNow(-30)),
    ]);

    expect(plan).toEqual({
      outcomes: [
        { id: 'e1', status: 'stale' },
        { id: 'e2', status: 'stale' },
      ],
      toApply: [],
    });
  });

  it('marks as stale both offline events on a base older than a review made on the computer', () => {
    const computer = reviewedCard(
      'card',
      2,
      at('2026-12-20T10:00:00Z'),
      at('2026-12-15T10:00:00Z'),
    );
    const base = at('2026-12-15T08:00:00Z');

    const plan = reconcile(
      [
        pending('bus-1', 'card', 3, at('2026-12-15T09:30:00Z'), base),
        pending('bus-2', 'card', 3, at('2026-12-15T10:30:00Z'), base),
      ],
      [computer],
    );

    expect(plan.outcomes).toEqual([
      { id: 'bus-1', status: 'stale' },
      { id: 'bus-2', status: 'stale' },
    ]);
  });

  it('keeps the chains of different cards independent', () => {
    const other = reviewedCard('other', 2, NOW, STORED_LAST_REVIEW);

    const plan = reconcile(
      [
        pending('e1', 'card', 3, minutesFromNow(-20), at('2026-12-01T00:00:00Z')),
        pending('e2', 'other', 3, minutesFromNow(-10), STORED_LAST_REVIEW),
      ],
      [stored, other],
    );

    expect(plan.outcomes).toEqual([{ id: 'e1', status: 'stale' }]);
    expect(plan.toApply.map((event) => event.id)).toEqual(['e2']);
  });

  it('returns the same plan for the same events in any order', () => {
    const events = [
      pending('e1', 'card', 1, minutesFromNow(-30), STORED_LAST_REVIEW),
      pending('e2', 'card', 4, minutesFromNow(-10), minutesFromNow(-30)),
    ];

    expect(reconcile([...events].reverse())).toEqual(reconcile(events));
  });
});

describe('settleSnapshot — the answers carried into the downloaded cards', () => {
  const base = at('2026-12-05T12:00:00Z');
  const card = reviewedCard('a', 2, NOW, base);
  const event = pending('e1', 'a', 3, NOW, base);

  it.each(['applied', 'already_applied'] as const)('moves the card forward when %s', (status) => {
    const { cards, newLogs } = settleSnapshot([card], [event], [{ id: 'e1', status }], SETTINGS);

    expect(cards[0]?.fsrs).toEqual(scheduleReview('a', card.fsrs, 3, NOW, SETTINGS).card);
    expect(newLogs).toEqual([]);
  });

  it.each(['stale', 'removed', 'not_found'] as const)('takes the card out when %s', (status) => {
    expect(settleSnapshot([card], [event], [{ id: 'e1', status }], SETTINGS).cards).toEqual([]);
  });

  it.each([
    ['rejected by the clock', [{ id: 'e1', status: 'rejected' as const }]],
    ['without an answer', []],
  ])('keeps the card as it is when %s', (_case, results) => {
    expect(settleSnapshot([card], [event], results, SETTINGS).cards).toEqual([card]);
  });

  it('leaves a card downloaded after the event, so nothing is applied twice', () => {
    const newer = reviewedCard('a', 2, NOW, NOW);

    const settled = settleSnapshot(
      [newer],
      [event],
      [{ id: 'e1', status: 'already_applied' }],
      SETTINGS,
    );

    expect(settled.cards).toEqual([newer]);
  });

  it('chains the reviews of a card and logs the introduction of a new one', () => {
    const fresh = newCard('n');
    const first = pending('e1', 'n', 1, NOW, null);
    const second = pending('e2', 'n', 3, minutesFromNow(2), NOW);

    const settled = settleSnapshot(
      [fresh],
      [second, first],
      [
        { id: 'e1', status: 'applied' },
        { id: 'e2', status: 'applied' },
      ],
      SETTINGS,
    );

    expect(settled.cards[0]?.fsrs.lastReview).toEqual(minutesFromNow(2));
    expect(settled.newLogs).toEqual([{ reviewedAt: NOW }]);
  });
});

describe('SPEC-019 CA-19 — the exam date offline and on sync', () => {
  const EXAM_SETTINGS = { ...SETTINGS, examDate: '2027-03-10' };
  const LAST_REVIEW = at('2026-10-01T15:00:00Z');
  const mature = makeCard('mature', {
    fsrs: {
      state: 2,
      due: at('2027-02-01T03:00:00Z'),
      lastReview: LAST_REVIEW,
      stability: 120,
      difficulty: 5,
      scheduledDays: 120,
      reps: 6,
    },
  });
  const firstAt = at('2027-02-05T12:00:00Z');
  const secondAt = at('2027-02-20T12:00:00Z');

  it('gives the replayed queue and the server the same due for each card', () => {
    const first = scheduleReview('mature', mature.fsrs, 3, firstAt, EXAM_SETTINGS);
    const events = [
      pending('e1', 'mature', 3, firstAt, LAST_REVIEW),
      pending('e2', 'mature', 3, secondAt, firstAt),
    ];

    const replayed = replayPendingReviews([mature], events, EXAM_SETTINGS);
    const plan = reconcileReviewEvents(
      events,
      new Map([['mature', mature]]),
      new Set(),
      at('2027-02-21T12:00:00Z'),
      EXAM_SETTINGS,
    );

    expect(calendarDay(first.card.due) <= '2027-03-09').toBe(true);
    expect(plan.outcomes).toEqual([]);
    expect(plan.toApply.map((entry) => entry.scheduled.card.due)).toEqual([
      first.card.due,
      replayed.cards[0]?.fsrs.due,
    ]);
  });
});

function calendarDay(instant: Date): string {
  return new Date(instant.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}
