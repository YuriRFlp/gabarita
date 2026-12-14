import { describe, expect, it } from 'vitest';
import type { FsrsCardState, FsrsState, StoredCard } from './card-types';
import {
  LEARN_AHEAD_MINUTES,
  buildReviewQueue,
  countNewIntroducedToday,
  isCardReviewable,
  studyDayStart,
  type ReviewQueueInput,
} from './queue';

const NOW = new Date('2026-12-15T12:00:00Z');
const MINUTE_MS = 60_000;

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
    createdAt: new Date('2026-12-01T12:00:00Z'),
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

function cardIn(state: FsrsState, id: string, due: Date, overrides: CardOverrides = {}) {
  return makeCard(id, { ...overrides, fsrs: { state, due, reps: 1, ...overrides.fsrs } });
}

function queue(cards: ReadonlyArray<StoredCard>, overrides: Partial<ReviewQueueInput> = {}) {
  return buildReviewQueue({
    cards,
    newIntroducedToday: 0,
    newCardsPerDay: 20,
    now: NOW,
    ...overrides,
  });
}

function ids(cards: ReadonlyArray<StoredCard>, overrides: Partial<ReviewQueueInput> = {}) {
  return queue(cards, overrides).items.map((item) => item.cardId);
}

describe('isCardReviewable — CA-9', () => {
  it('leaves out a suspended card', () => {
    expect(isCardReviewable(makeCard('a', { suspended: true }))).toBe(false);
  });

  it('leaves out the card of an outdated question', () => {
    expect(isCardReviewable(makeCard('a', { question: { annulled: false, outdated: true } }))).toBe(
      false,
    );
  });

  it('leaves out the card of an annulled question (Q2)', () => {
    expect(isCardReviewable(makeCard('a', { question: { annulled: true, outdated: false } }))).toBe(
      false,
    );
  });

  it('keeps a concept card that is not suspended', () => {
    expect(
      isCardReviewable(makeCard('a', { type: 'concept', questionId: null, question: null })),
    ).toBe(true);
  });

  it('keeps a question card of a valid question', () => {
    expect(isCardReviewable(makeCard('a'))).toBe(true);
  });

  it('returns the card to the queue with its FSRS state once the question is no longer outdated', () => {
    const outdated = cardIn(2, 'a', NOW, {
      question: { annulled: false, outdated: true },
      fsrs: { stability: 12, reps: 5 },
    });
    const restored = { ...outdated, question: { annulled: false, outdated: false } };

    expect(ids([outdated])).toEqual([]);
    expect(queue([restored]).items).toEqual([{ cardId: 'a', kind: 'review', overdue: false }]);
    expect(restored.fsrs).toBe(outdated.fsrs);
  });
});

describe('buildReviewQueue — CA-10: due cards', () => {
  it('includes a review card due at the last minute of today in Brasília', () => {
    expect(ids([cardIn(2, 'a', new Date('2026-12-16T02:59:00Z'))])).toEqual(['a']);
  });

  it('leaves out a review card due at midnight of tomorrow in Brasília', () => {
    expect(ids([cardIn(2, 'a', new Date('2026-12-16T03:00:00Z'))])).toEqual([]);
  });

  it('includes a learning card due exactly now', () => {
    expect(ids([cardIn(1, 'a', NOW), cardIn(2, 'b', NOW)])).toContain('a');
  });

  it('leaves out a learning card due one second later while other cards remain', () => {
    const learning = cardIn(1, 'a', new Date(NOW.getTime() + 1000));

    expect(ids([learning, cardIn(2, 'b', NOW)])).toEqual(['b']);
  });

  it('includes a relearning card only from the instant it is due', () => {
    const relearning = cardIn(3, 'a', new Date(NOW.getTime() + 1000));
    const review = cardIn(2, 'b', NOW);

    expect(ids([relearning, review])).toEqual(['b']);
    expect(ids([relearning, review], { now: new Date(NOW.getTime() + 1000) })).toEqual(['a', 'b']);
  });
});

describe('studyDayStart', () => {
  it('is midnight in Brasília of the day of the instant', () => {
    expect(studyDayStart(new Date('2026-12-16T02:59:00Z'))).toEqual(
      new Date('2026-12-15T03:00:00Z'),
    );
  });
});

describe('countNewIntroducedToday — CA-11', () => {
  it('counts logs of new cards rated today in Brasília', () => {
    const logs = [
      { state: 0 as const, reviewedAt: new Date('2026-12-15T03:00:00Z') },
      { state: 0 as const, reviewedAt: new Date('2026-12-15T11:00:00Z') },
    ];

    expect(countNewIntroducedToday(logs, NOW)).toBe(2);
  });

  it('does not count a log from 23h59 of yesterday in Brasília', () => {
    const logs = [{ state: 0 as const, reviewedAt: new Date('2026-12-15T02:59:00Z') }];

    expect(countNewIntroducedToday(logs, NOW)).toBe(0);
  });

  it('does not count the log of a card that was already in review', () => {
    const logs = [{ state: 2 as const, reviewedAt: new Date('2026-12-15T11:00:00Z') }];

    expect(countNewIntroducedToday(logs, NOW)).toBe(0);
  });
});

describe('buildReviewQueue — CA-11: new cards per day', () => {
  const thirtyNew = Array.from({ length: 30 }, (_, index) =>
    makeCard(`n${String(index).padStart(2, '0')}`),
  );

  it('offers only what is left of the daily limit and reports the rest as waiting', () => {
    const result = queue(thirtyNew, { newIntroducedToday: 5, newCardsPerDay: 20 });

    expect(result.counts.new).toBe(15);
    expect(result.newWaiting).toBe(15);
  });

  it('offers no new card with a limit of 0', () => {
    const result = queue(thirtyNew, { newCardsPerDay: 0 });

    expect(result.items).toEqual([]);
    expect(result.newWaiting).toBe(30);
  });

  it('offers no new card when more were introduced than the limit', () => {
    expect(queue(thirtyNew, { newIntroducedToday: 25 }).counts.new).toBe(0);
  });

  it('does not count new cards against reviews, which have no daily cap (Q3)', () => {
    const reviews = Array.from({ length: 50 }, (_, index) => cardIn(2, `r${index}`, NOW));

    expect(queue(reviews, { newCardsPerDay: 0 }).counts.review).toBe(50);
  });
});

describe('buildReviewQueue — CA-12: order', () => {
  const cards = [
    makeCard('new-late', { createdAt: new Date('2026-12-10T00:00:00Z') }),
    makeCard('new-b', { createdAt: new Date('2026-12-02T00:00:00Z') }),
    makeCard('new-a', { createdAt: new Date('2026-12-02T00:00:00Z') }),
    cardIn(2, 'review-late', new Date('2026-12-15T20:00:00Z')),
    cardIn(2, 'review-early', new Date('2026-12-10T08:00:00Z')),
    cardIn(3, 'relearning', new Date('2026-12-15T11:00:00Z')),
    cardIn(1, 'learning-b', new Date('2026-12-15T11:30:00Z')),
    cardIn(1, 'learning-a', new Date('2026-12-15T11:30:00Z')),
  ];

  it('puts learning first, then reviews by due, then new cards by creation, ties by id', () => {
    expect(ids(cards)).toEqual([
      'relearning',
      'learning-a',
      'learning-b',
      'review-early',
      'review-late',
      'new-a',
      'new-b',
      'new-late',
    ]);
  });

  it('gives the same order for the same input in any order', () => {
    expect(ids([...cards].reverse())).toEqual(ids(cards));
  });
});

describe('buildReviewQueue — CA-13: learn ahead', () => {
  it('shows a learning card due within the window when nothing else is left', () => {
    expect(ids([cardIn(1, 'a', minutesFromNow(LEARN_AHEAD_MINUTES))])).toEqual(['a']);
  });

  it('keeps a learning card beyond the window out and reports when it returns', () => {
    const result = queue([cardIn(1, 'a', minutesFromNow(21))]);

    expect(result.items).toEqual([]);
    expect(result.next).toEqual({
      kind: 'learning',
      at: new Date('2026-12-15T12:21:00Z'),
      count: 1,
    });
  });

  it('does not learn ahead while other cards are due', () => {
    expect(ids([cardIn(1, 'a', minutesFromNow(5)), cardIn(2, 'b', NOW)])).toEqual(['b']);
  });

  it('takes the window as a parameter', () => {
    expect(ids([cardIn(1, 'a', minutesFromNow(21))], { learnAheadMinutes: 30 })).toEqual(['a']);
  });
});

describe('buildReviewQueue — CA-14: summary', () => {
  it('counts learning, review and new items', () => {
    const result = queue([
      cardIn(1, 'l', NOW),
      cardIn(2, 'r1', NOW),
      cardIn(2, 'r2', NOW),
      makeCard('n'),
    ]);

    expect(result.counts).toEqual({ learning: 1, review: 2, new: 1 });
  });

  it('marks a review card due on an earlier day as overdue', () => {
    const result = queue([
      cardIn(2, 'late', new Date('2026-12-15T02:59:00Z')),
      cardIn(2, 'today', new Date('2026-12-15T03:00:00Z')),
    ]);

    expect(result.items).toEqual([
      { cardId: 'late', kind: 'review', overdue: true },
      { cardId: 'today', kind: 'review', overdue: false },
    ]);
  });

  it('gives the next due day of a review card', () => {
    const result = queue([cardIn(2, 'a', new Date('2026-12-18T15:00:00Z'))]);

    expect(result.next).toEqual({ kind: 'day', date: '2026-12-18' });
  });

  it('gives a day, not an hour, for a learning card due tomorrow', () => {
    const result = queue([cardIn(3, 'a', new Date('2026-12-16T03:10:00Z'))]);

    expect(result.next).toEqual({ kind: 'day', date: '2026-12-16' });
  });

  it('gives the earliest of the cards left out of the queue', () => {
    const result = queue([
      cardIn(2, 'later', new Date('2026-12-20T15:00:00Z')),
      cardIn(1, 'soon', minutesFromNow(45)),
      cardIn(2, 'due', NOW),
    ]);

    expect(result.next).toEqual({ kind: 'learning', at: minutesFromNow(45), count: 1 });
  });

  it('counts the learning cards that come back later today, not those of another day', () => {
    const result = queue([
      cardIn(1, 'a', minutesFromNow(30)),
      cardIn(3, 'b', minutesFromNow(90)),
      cardIn(1, 'c', new Date('2026-12-16T03:00:00Z')),
      cardIn(2, 'd', new Date('2026-12-18T15:00:00Z')),
    ]);

    expect(result.next).toEqual({ kind: 'learning', at: minutesFromNow(30), count: 2 });
  });

  it('has no next due when only new cards are left', () => {
    expect(queue([makeCard('n')], { newCardsPerDay: 0 }).next).toBeNull();
  });

  it('has no cards when every card is suspended or derived-suspended', () => {
    const result = queue([
      makeCard('a', { suspended: true }),
      makeCard('b', { question: { annulled: false, outdated: true } }),
    ]);

    expect(result).toEqual({
      items: [],
      counts: { learning: 0, review: 0, new: 0 },
      newWaiting: 0,
      next: null,
      hasCards: false,
    });
  });

  it('has cards when the queue is done for today', () => {
    expect(queue([cardIn(2, 'a', new Date('2026-12-18T15:00:00Z'))]).hasCards).toBe(true);
  });
});
