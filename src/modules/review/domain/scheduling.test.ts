import {
  fsrs,
  GenSeedStrategyWithCardId,
  generatorParameters,
  Rating as FsrsRating,
  State,
  StrategyMode,
  type Grade,
} from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import type { FsrsCardState, Rating } from './card-types';
import { RATINGS, formatInterval, previewIntervals, scheduleReview } from './scheduling';

const NOW = new Date('2026-12-15T12:00:00Z');
const CARD_ID = '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11';
const DAY_MS = 86_400_000;
const SETTINGS = { desiredRetention: 0.9, examDate: null };

const NEW_CARD: FsrsCardState = {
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
};

const REVIEW_CARD: FsrsCardState = {
  due: NOW,
  stability: 10,
  difficulty: 5,
  elapsedDays: 10,
  scheduledDays: 10,
  learningSteps: 0,
  reps: 5,
  lapses: 1,
  state: 2,
  lastReview: new Date(NOW.getTime() - 10 * DAY_MS),
};

const GRADES: Record<Rating, Grade> = {
  1: FsrsRating.Again,
  2: FsrsRating.Hard,
  3: FsrsRating.Good,
  4: FsrsRating.Easy,
};

function libraryNext(card: FsrsCardState, rating: Rating, retention = 0.9) {
  const scheduler = fsrs(
    generatorParameters({
      request_retention: retention,
      enable_fuzz: true,
      enable_short_term: true,
    }),
  ).useStrategy(StrategyMode.SEED, GenSeedStrategyWithCardId('card_id'));
  const input = {
    card_id: CARD_ID,
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.lastReview ?? undefined,
  };
  return scheduler.next(input, NOW, GRADES[rating]);
}

describe.each([
  ['a new card', NEW_CARD],
  ['a review card', REVIEW_CARD],
])('scheduleReview — CA-15: %s', (_, card) => {
  it.each(RATINGS)('matches ts-fsrs for rating %i', (rating) => {
    const expected = libraryNext(card, rating);

    const { card: next, log } = scheduleReview(CARD_ID, card, rating, NOW, SETTINGS);

    expect(next).toEqual({
      due: expected.card.due,
      stability: expected.card.stability,
      difficulty: expected.card.difficulty,
      elapsedDays: expected.card.elapsed_days,
      scheduledDays: expected.card.scheduled_days,
      learningSteps: expected.card.learning_steps,
      reps: expected.card.reps,
      lapses: expected.card.lapses,
      state: expected.card.state,
      lastReview: NOW,
    });
    expect(log).toEqual({
      rating,
      state: expected.log.state,
      due: expected.log.due,
      stability: expected.log.stability,
      difficulty: expected.log.difficulty,
      elapsedDays: expected.log.elapsed_days,
      lastElapsedDays: expected.log.last_elapsed_days,
      scheduledDays: expected.log.scheduled_days,
      learningSteps: expected.log.learning_steps,
      reviewedAt: NOW,
    });
  });

  it('gives the same result for the same input, with fuzz on', () => {
    expect(scheduleReview(CARD_ID, card, 3, NOW, SETTINGS)).toEqual(
      scheduleReview(CARD_ID, card, 3, NOW, SETTINGS),
    );
  });
});

describe('scheduleReview — CA-15: state transitions', () => {
  it('logs the state before the review of a new card', () => {
    expect(scheduleReview(CARD_ID, NEW_CARD, 3, NOW, SETTINGS).log.state).toBe(State.New);
  });

  it('takes a new card to learning and counts the repetition', () => {
    const { card } = scheduleReview(CARD_ID, NEW_CARD, 3, NOW, SETTINGS);

    expect(card).toMatchObject({ state: 1, reps: 1, lapses: 0, lastReview: NOW });
  });

  it('adds a lapse and moves a review card to relearning on Errei', () => {
    const { card } = scheduleReview(CARD_ID, REVIEW_CARD, 1, NOW, SETTINGS);

    expect(card).toMatchObject({ state: 3, lapses: 2, reps: 6 });
  });

  it('keeps a review card in review on Bom, with a due date in days', () => {
    const { card } = scheduleReview(CARD_ID, REVIEW_CARD, 3, NOW, SETTINGS);

    expect(card.state).toBe(2);
    expect(card.due.getTime() - NOW.getTime()).toBeGreaterThanOrEqual(DAY_MS);
  });
});

describe('scheduleReview — CA-16: desired retention', () => {
  it('gives Bom a longer interval with retention 0.80 than with 0.90', () => {
    const at90 = scheduleReview(CARD_ID, REVIEW_CARD, 3, NOW, {
      desiredRetention: 0.9,
      examDate: null,
    }).card;
    const at80 = scheduleReview(CARD_ID, REVIEW_CARD, 3, NOW, {
      desiredRetention: 0.8,
      examDate: null,
    }).card;

    expect(at80.scheduledDays).toBeGreaterThan(at90.scheduledDays);
    expect(at80.due.getTime()).toBeGreaterThan(at90.due.getTime());
  });
});

describe('previewIntervals — CA-17', () => {
  it('gives each rating the due date of scheduleReview and its label', () => {
    const preview = previewIntervals(CARD_ID, REVIEW_CARD, NOW, SETTINGS);

    for (const rating of RATINGS) {
      const { due } = scheduleReview(CARD_ID, REVIEW_CARD, rating, NOW, SETTINGS).card;
      expect(preview[rating]).toEqual({ due, label: formatInterval(NOW, due) });
    }
  });

  it('labels the learning steps of a new card in minutes', () => {
    const preview = previewIntervals(CARD_ID, NEW_CARD, NOW, SETTINGS);

    expect(preview[1].label).toBe('1 min');
    expect(preview[3].label).toBe('10 min');
  });
});

describe('fuzz — CA-29: the interval shown is the interval written', () => {
  // A stability of months, so that the fuzz has a range of several days to pick from.
  const MATURE: FsrsCardState = {
    ...REVIEW_CARD,
    stability: 120,
    elapsedDays: 120,
    scheduledDays: 120,
    lastReview: new Date(NOW.getTime() - 120 * DAY_MS),
  };
  const gap = (cardId: string, rating: Rating, now: Date) =>
    scheduleReview(cardId, MATURE, rating, now, SETTINGS).card.due.getTime() - now.getTime();

  it.each(RATINGS)('gives rating %i the same interval when written later', (rating) => {
    const shown = previewIntervals(CARD_ID, MATURE, NOW, SETTINGS)[rating];

    for (const delay of [1, 1_000, 37_000, 600_000, 3_600_000]) {
      const writtenAt = new Date(NOW.getTime() + delay);
      expect(gap(CARD_ID, rating, writtenAt)).toBe(shown.due.getTime() - NOW.getTime());
    }
  });

  it('still spreads different cards over different intervals', () => {
    const intervals = new Set(
      Array.from({ length: 30 }, (_, index) => gap(`card-${index}`, 3, NOW)),
    );

    expect(intervals.size).toBeGreaterThan(1);
  });
});

describe('formatInterval — CA-17', () => {
  const after = (ms: number) => formatInterval(NOW, new Date(NOW.getTime() + ms));
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it.each([
    [10 * MINUTE, '10 min'],
    [59 * MINUTE, '59 min'],
    [0, '1 min'],
    [5 * HOUR, '5 h'],
    [23 * HOUR, '23 h'],
    [DAY_MS, '1 dia'],
    [3 * DAY_MS, '3 dias'],
    [30 * DAY_MS, '30 dias'],
    [31 * DAY_MS, '1 mês'],
    [45 * DAY_MS, '1,5 mês'],
    [120 * DAY_MS, '4 meses'],
    [365 * DAY_MS, '12,2 meses'],
    [438 * DAY_MS, '1,2 ano'],
    [730 * DAY_MS, '2 anos'],
  ])('labels %i ms as "%s"', (ms, label) => {
    expect(after(ms)).toBe(label);
  });

  it('never labels a past instant as negative', () => {
    expect(formatInterval(NOW, new Date(NOW.getTime() - HOUR))).toBe('1 min');
  });
});

describe('SPEC-019 CA-6 — without an exam date', () => {
  it.each(RATINGS)('gives rating %i exactly what ts-fsrs gives', (rating) => {
    const expected = libraryNext(REVIEW_CARD, rating);

    const { card } = scheduleReview(CARD_ID, REVIEW_CARD, rating, NOW, SETTINGS);

    expect(card.due).toEqual(expected.card.due);
    expect(card.scheduledDays).toBe(expected.card.scheduled_days);
  });
});

describe('SPEC-019 CA-10 — previewIntervals with an exam date', () => {
  const REVIEWED_AT = new Date('2027-02-09T12:00:00Z');
  const WITH_EXAM = { desiredRetention: 0.9, examDate: '2027-03-10' };
  const MATURE: FsrsCardState = {
    ...REVIEW_CARD,
    due: REVIEWED_AT,
    stability: 120,
    elapsedDays: 120,
    scheduledDays: 120,
    lastReview: new Date(REVIEWED_AT.getTime() - 120 * DAY_MS),
  };

  it('shows the interval already brought into the final stretch', () => {
    const natural = previewIntervals(CARD_ID, MATURE, REVIEWED_AT, SETTINGS)[3];
    const shown = previewIntervals(CARD_ID, MATURE, REVIEWED_AT, WITH_EXAM)[3];

    expect(natural.label).toMatch(/mês|meses/);
    expect(shown.label).toMatch(/^\d+ dias?$/);
    expect(shown.due.getTime()).toBeLessThan(natural.due.getTime());
  });

  it.each([2, 3, 4] as const)(
    'shows for rating %i the due written later the same day',
    (rating) => {
      const shown = previewIntervals(CARD_ID, MATURE, REVIEWED_AT, WITH_EXAM)[rating];
      const writtenAt = new Date(REVIEWED_AT.getTime() + 3_600_000);

      expect(scheduleReview(CARD_ID, MATURE, rating, writtenAt, WITH_EXAM).card.due).toEqual(
        shown.due,
      );
    },
  );

  it('shows for Errei the same relearning step it writes', () => {
    const shown = previewIntervals(CARD_ID, MATURE, REVIEWED_AT, WITH_EXAM)[1];

    expect(shown.label).toBe('10 min');
    expect(scheduleReview(CARD_ID, MATURE, 1, REVIEWED_AT, WITH_EXAM).card.due).toEqual(shown.due);
  });
});
