import { describe, expect, it } from 'vitest';
import type { FsrsCardState, Rating, StoredCard } from './card-types';
import {
  applyFinalPassMoves,
  finalPassDayIndex,
  placeForFinalPass,
  planFinalPassPull,
} from './exam-schedule';
import { RATINGS, previewIntervals, scheduleReview } from './scheduling';

const EXAM = '2027-03-10';
const FIRST_DAY_START = new Date('2027-02-10T03:00:00Z');
const LAST_DAY_START = new Date('2027-03-09T03:00:00Z');
const DAY_MS = 86_400_000;
const CARD_ID = '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11';
const BEFORE_STRETCH = new Date('2027-02-09T12:00:00Z');

const at = (iso: string) => new Date(iso);
const withExam = { desiredRetention: 0.9, examDate: EXAM };
const withoutExam = { desiredRetention: 0.9, examDate: null };

function mature(reviewedAt: Date, stability = 120): FsrsCardState {
  return {
    due: reviewedAt,
    stability,
    difficulty: 5,
    elapsedDays: stability,
    scheduledDays: stability,
    learningSteps: 0,
    reps: 6,
    lapses: 0,
    state: 2,
    lastReview: new Date(reviewedAt.getTime() - stability * DAY_MS),
  };
}

function cardIds(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `0000${index.toString(16)}`.slice(-4) + '-5f5c-4b9e-9a51-2b8f6f0f1a01',
  );
}

function brasiliaDay(instant: Date): string {
  return new Date(instant.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

describe('scheduleReview with an exam date — SPEC-019 CA-7', () => {
  const card = mature(BEFORE_STRETCH);

  it.each([2, 3, 4] as const)(
    'brings rating %i into the final stretch, at the start of a day in Brasília',
    (rating) => {
      const natural = scheduleReview(CARD_ID, card, rating, BEFORE_STRETCH, withoutExam);
      const placed = scheduleReview(CARD_ID, card, rating, BEFORE_STRETCH, withExam);

      expect(natural.card.due.getTime()).toBeGreaterThan(LAST_DAY_START.getTime() + DAY_MS);
      expect(placed.card.due.getTime()).toBeGreaterThanOrEqual(FIRST_DAY_START.getTime());
      expect(placed.card.due.getTime()).toBeLessThanOrEqual(LAST_DAY_START.getTime());
      expect(placed.card.due.getUTCHours()).toBe(3);
      expect(placed.card.due.getUTCMinutes()).toBe(0);
      expect(placed.card.scheduledDays).toBe(
        Math.round((placed.card.due.getTime() - at('2027-02-09T03:00:00Z').getTime()) / DAY_MS),
      );
      expect(placed.card).toEqual({
        ...natural.card,
        due: placed.card.due,
        scheduledDays: placed.card.scheduledDays,
      });
      expect(placed.log).toEqual(natural.log);
    },
  );

  it('places every rating over many cards, with fuzz, inside the 28 days', () => {
    for (const id of cardIds(50)) {
      for (const rating of [2, 3, 4] as const) {
        const { due } = scheduleReview(id, card, rating, BEFORE_STRETCH, withExam).card;
        const day = brasiliaDay(due);
        expect(day >= '2027-02-10' && day <= '2027-03-09').toBe(true);
      }
    }
  });

  it('places Fácil even when the library pushes it above Bom', () => {
    const good = scheduleReview(CARD_ID, card, 3, BEFORE_STRETCH, withoutExam).card;
    const easy = scheduleReview(CARD_ID, card, 4, BEFORE_STRETCH, withoutExam).card;
    const placedEasy = scheduleReview(CARD_ID, card, 4, BEFORE_STRETCH, withExam).card;

    expect(easy.due.getTime()).toBeGreaterThan(good.due.getTime());
    expect(placedEasy.due.getTime()).toBeLessThanOrEqual(LAST_DAY_START.getTime());
  });
});

describe('scheduleReview with an exam date — SPEC-019 CA-8: left as the library gives it', () => {
  const same = (cardState: FsrsCardState, rating: Rating, now: Date) =>
    expect(scheduleReview(CARD_ID, cardState, rating, now, withExam)).toEqual(
      scheduleReview(CARD_ID, cardState, rating, now, withoutExam),
    );

  it('(a) when the natural due falls on the eve or before', () => {
    const young = mature(BEFORE_STRETCH, 4);
    const natural = scheduleReview(CARD_ID, young, 3, BEFORE_STRETCH, withoutExam).card;

    expect(brasiliaDay(natural.due) <= '2027-03-09').toBe(true);
    same(young, 3, BEFORE_STRETCH);
  });

  it('(b) when the review is in the final stretch, from its first instant', () => {
    const firstInstant = at('2027-02-10T03:00:00Z');
    const natural = scheduleReview(CARD_ID, mature(firstInstant), 3, firstInstant, withoutExam);

    expect(brasiliaDay(natural.card.due) > '2027-03-09').toBe(true);
    same(mature(firstInstant), 3, firstInstant);
    same(mature(at('2027-03-01T15:00:00Z')), 3, at('2027-03-01T15:00:00Z'));
  });

  it('(b) brings forward a review one minute before the final stretch', () => {
    const lastMinute = at('2027-02-10T02:59:00Z');
    const placed = scheduleReview(CARD_ID, mature(lastMinute), 3, lastMinute, withExam).card;

    expect(placed.due.getTime()).toBeLessThanOrEqual(LAST_DAY_START.getTime());
  });

  it.each(['2027-03-10T15:00:00Z', '2027-03-11T15:00:00Z', '2028-01-01T15:00:00Z'])(
    '(c) when the review is on the exam day or after (%s)',
    (iso) => {
      same(mature(at(iso)), 3, at(iso));
    },
  );

  it('(d) when Errei sends a review card to relearning in minutes', () => {
    const relearning = scheduleReview(CARD_ID, mature(BEFORE_STRETCH), 1, BEFORE_STRETCH, withExam);

    expect(relearning.card.state).toBe(3);
    expect(relearning.card.due.getTime() - BEFORE_STRETCH.getTime()).toBe(10 * 60_000);
    same(mature(BEFORE_STRETCH), 1, BEFORE_STRETCH);
  });
});

describe('finalPassDayIndex — SPEC-019 CA-9', () => {
  it('gives the same day for the same card and reps', () => {
    expect(finalPassDayIndex(CARD_ID, 6, 28)).toBe(finalPassDayIndex(CARD_ID, 6, 28));
  });

  it('gives the same due for the same card, rating and instant', () => {
    const card = mature(BEFORE_STRETCH);

    expect(scheduleReview(CARD_ID, card, 3, BEFORE_STRETCH, withExam)).toEqual(
      scheduleReview(CARD_ID, card, 3, BEFORE_STRETCH, withExam),
    );
  });

  it('spreads 280 cards over all the 28 days, with at most 25 on one', () => {
    const counts = new Array<number>(28).fill(0);
    for (const id of cardIds(280)) {
      const index = finalPassDayIndex(id, 6, 28);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(28);
      counts[index] = (counts[index] ?? 0) + 1;
    }

    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...counts)).toBeLessThanOrEqual(25);
  });

  it('ignores the review instant: placeForFinalPass depends on the day only', () => {
    const next = scheduleReview(CARD_ID, mature(BEFORE_STRETCH), 3, BEFORE_STRETCH, withoutExam);
    const morning = placeForFinalPass(CARD_ID, next.card, at('2027-02-09T10:00:00Z'), EXAM);
    const night = placeForFinalPass(CARD_ID, next.card, at('2027-02-10T02:00:00Z'), EXAM);

    expect(morning.due).toEqual(night.due);
  });
});

type FsrsOverrides = Partial<FsrsCardState>;

function stored(id: string, fsrs: FsrsOverrides, extra: Partial<StoredCard> = {}): StoredCard {
  return {
    id,
    type: 'question',
    questionId: `question-${id}`,
    subtopicId: null,
    suspended: false,
    createdAt: at('2026-06-01T00:00:00Z'),
    question: { annulled: false, outdated: false },
    ...extra,
    fsrs: {
      due: at('2027-05-01T03:00:00Z'),
      stability: 100,
      difficulty: 5,
      elapsedDays: 100,
      scheduledDays: 100,
      learningSteps: 0,
      reps: 5,
      lapses: 0,
      state: 2,
      lastReview: at('2027-01-20T15:00:00Z'),
      ...fsrs,
    },
  };
}

describe('planFinalPassPull — SPEC-019 CA-11', () => {
  const NOW = at('2027-03-06T15:00:00Z');
  const cards = [
    stored('f', { due: at('2027-06-01T03:00:00Z') }),
    stored('b', { due: at('2027-04-01T03:00:00Z') }),
    stored('a', { due: at('2027-04-01T03:00:00Z') }),
    stored('e', { due: at('2027-05-01T03:00:00Z') }),
    stored('c', { due: at('2027-04-15T03:00:00Z') }),
    stored('d', { due: at('2027-04-20T03:00:00Z'), state: 3 }),
  ];

  it('spreads the cards in due order over the days left, at 00h00 in Brasília', () => {
    const plan = planFinalPassPull(cards, EXAM, NOW);

    expect(plan.map((move) => [move.cardId, move.due.toISOString()])).toEqual([
      ['a', '2027-03-07T03:00:00.000Z'],
      ['b', '2027-03-07T03:00:00.000Z'],
      ['c', '2027-03-08T03:00:00.000Z'],
      ['d', '2027-03-08T03:00:00.000Z'],
      ['e', '2027-03-09T03:00:00.000Z'],
      ['f', '2027-03-09T03:00:00.000Z'],
    ]);
  });

  it('carries the last review and the due it read', () => {
    const [move] = planFinalPassPull([cards[0] as StoredCard], EXAM, NOW);

    expect(move).toEqual({
      cardId: 'f',
      expectedLastReview: at('2027-01-20T15:00:00Z'),
      expectedDue: at('2027-06-01T03:00:00Z'),
      due: at('2027-03-07T03:00:00Z'),
    });
  });
});

describe('planFinalPassPull — SPEC-019 CA-12: what stays out', () => {
  const NOW = at('2027-03-06T15:00:00Z');
  const eligible = stored('in', {});
  const plannedIds = (
    cards: ReadonlyArray<StoredCard>,
    examDate: string | null = EXAM,
    now = NOW,
  ) => planFinalPassPull(cards, examDate, now).map((move) => move.cardId);

  it('leaves out a new card', () => {
    expect(plannedIds([stored('new', { state: 0, lastReview: null }), eligible])).toEqual(['in']);
  });

  it('leaves out a card due on the eve or before', () => {
    const onEve = stored('eve', { due: at('2027-03-10T02:59:00Z') });

    expect(plannedIds([onEve, eligible])).toEqual(['in']);
  });

  it('leaves out a card already reviewed in the final stretch', () => {
    const reviewed = stored('reviewed', { lastReview: at('2027-02-10T03:00:00Z') });
    const justBefore = stored('before', { lastReview: at('2027-02-10T02:59:00Z') });

    expect(plannedIds([reviewed, justBefore])).toEqual(['before']);
  });

  it('plans nothing without a date', () => {
    expect(plannedIds([eligible], null)).toEqual([]);
  });

  it('plans nothing on the exam day, after it, or on the eve', () => {
    expect(plannedIds([eligible], EXAM, at('2027-03-10T15:00:00Z'))).toEqual([]);
    expect(plannedIds([eligible], EXAM, at('2027-03-12T15:00:00Z'))).toEqual([]);
    expect(plannedIds([eligible], EXAM, at('2027-03-09T15:00:00Z'))).toEqual([]);
  });

  it('brings in suspended cards, also by an annulled or outdated question', () => {
    const suspended = stored('s1', {}, { suspended: true });
    const annulled = stored('s2', {}, { question: { annulled: true, outdated: false } });
    const outdated = stored('s3', {}, { question: { annulled: false, outdated: true } });

    expect(plannedIds([suspended, annulled, outdated])).toEqual(['s1', 's2', 's3']);
  });
});

describe('planFinalPassPull — SPEC-019 CA-13: a distant exam', () => {
  const NOW = at('2026-12-17T12:00:00Z');
  const many = (count: number) =>
    cardIds(count).map((id, index) =>
      stored(id, { due: new Date(Date.parse('2027-04-01T03:00:00Z') + index * 60_000) }),
    );
  const perDay = (plan: ReturnType<typeof planFinalPassPull>) => {
    const counts = new Map<string, number>();
    for (const move of plan) {
      const day = brasiliaDay(move.due);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return counts;
  };

  it('uses the 28 days from 10/02 to 09/03/2027, 2 cards a day for 56 cards', () => {
    const counts = perDay(planFinalPassPull(many(56), EXAM, NOW));

    expect(counts.size).toBe(28);
    expect([...counts.keys()].sort()[0]).toBe('2027-02-10');
    expect([...counts.keys()].sort()[27]).toBe('2027-03-09');
    expect([...counts.values()].every((count) => count === 2)).toBe(true);
  });

  it('never puts more than 2 cards on a day for 30 cards', () => {
    const counts = perDay(planFinalPassPull(many(30), EXAM, NOW));

    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it('plans nothing once the plan is applied', () => {
    const cards = many(56);
    const applied = applyFinalPassMoves(cards, planFinalPassPull(cards, EXAM, NOW));

    expect(planFinalPassPull(applied, EXAM, NOW)).toEqual([]);
  });
});

describe('applyFinalPassMoves', () => {
  it('changes only the due of the moved cards', () => {
    const moved = stored('moved', {});
    const kept = stored('kept', {});
    const due = at('2027-03-01T03:00:00Z');

    const result = applyFinalPassMoves(
      [moved, kept],
      [{ cardId: 'moved', expectedLastReview: null, expectedDue: moved.fsrs.due, due }],
    );

    expect(result).toEqual([{ ...moved, fsrs: { ...moved.fsrs, due } }, kept]);
  });
});

describe('scheduleReview with an exam date — higher ratings never come earlier', () => {
  const reviewedAt = at('2027-01-20T15:00:00Z');
  const card = mature(reviewedAt, 20);
  const dues = (id: string, cardState: FsrsCardState, now: Date) =>
    ([1, 2, 3, 4] as const).map(
      (rating) => scheduleReview(id, cardState, rating, now, withExam).card.due,
    );

  it('keeps Difícil before the eve and puts Bom and Fácil no earlier than it', () => {
    const naturalHard = scheduleReview('b2', card, 2, reviewedAt, withoutExam).card.due;
    const naturalGood = scheduleReview('b2', card, 3, reviewedAt, withoutExam).card.due;
    const [, hard, good, easy] = dues('b2', card, reviewedAt);

    expect(brasiliaDay(naturalHard) <= '2027-03-09').toBe(true);
    expect(brasiliaDay(naturalGood) > '2027-03-09').toBe(true);
    expect(hard).toEqual(naturalHard);
    expect(good?.getTime()).toBeGreaterThanOrEqual(naturalHard.getTime());
    expect(easy?.getTime()).toBeGreaterThanOrEqual(good?.getTime() ?? 0);
    expect(brasiliaDay(easy ?? new Date(0)) <= '2027-03-09').toBe(true);
  });

  it('orders Errei ≤ Difícil ≤ Bom ≤ Fácil for many stabilities, days and cards', () => {
    const days = [
      '2026-11-20',
      '2026-12-20',
      '2027-01-10',
      '2027-01-25',
      '2027-02-05',
      '2027-02-09',
    ];
    for (const day of days) {
      const now = at(`${day}T15:00:00Z`);
      for (const stability of [3, 8, 15, 20, 30, 45, 60, 90, 180, 365]) {
        for (const id of cardIds(12)) {
          const times = dues(id, mature(now, stability), now).map((due) => due.getTime());
          expect(times).toEqual([...times].sort((a, b) => a - b));
        }
      }
    }
  });

  it('shows on the buttons the due written for each rating', () => {
    const preview = previewIntervals('b2', card, reviewedAt, withExam);

    expect(RATINGS.map((rating) => preview[rating].due)).toEqual(dues('b2', card, reviewedAt));
  });
});
