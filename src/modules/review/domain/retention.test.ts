import { fsrs } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import type { FsrsCardState } from './card-types';
import { averageRetentionByTopic, type RetentionCard } from './retention';

const NOW = new Date('2026-12-15T12:00:00Z');
const DAY_MS = 86_400_000;

function reviewed(stability: number, daysAgo: number): FsrsCardState {
  const lastReview = new Date(NOW.getTime() - daysAgo * DAY_MS);
  return {
    due: new Date(lastReview.getTime() + stability * DAY_MS),
    stability,
    difficulty: 5,
    elapsedDays: 0,
    scheduledDays: Math.round(stability),
    learningSteps: 0,
    reps: 3,
    lapses: 0,
    state: 2,
    lastReview,
  };
}

const NEVER_REVIEWED: FsrsCardState = {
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

function makeCard(topicIds: ReadonlyArray<string>, overrides: Partial<RetentionCard> = {}) {
  return {
    topicIds,
    suspended: false,
    question: { annulled: false, outdated: false },
    fsrs: reviewed(10, 5),
    ...overrides,
  } satisfies RetentionCard;
}

function libraryRetrievability(card: FsrsCardState): number {
  return fsrs().get_retrievability(
    {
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
    },
    NOW,
    false,
  );
}

describe('averageRetentionByTopic — CA-24', () => {
  it('uses the retrievability of ts-fsrs at the same instant', () => {
    const fsrsState = reviewed(10, 5);

    const retention = averageRetentionByTopic([makeCard(['redes'], { fsrs: fsrsState })], NOW);

    expect(retention.get('redes')).toBe(libraryRetrievability(fsrsState));
    expect(retention.get('redes')).toBeGreaterThan(0);
    expect(retention.get('redes')).toBeLessThan(1);
  });

  it('counts a question card in each topic of its question', () => {
    const retention = averageRetentionByTopic([makeCard(['redes', 'seg_infra'])], NOW);

    expect([...retention.keys()].sort()).toEqual(['redes', 'seg_infra']);
  });

  it('counts a card once in a topic listed twice', () => {
    const strong = reviewed(100, 1);
    const weak = reviewed(2, 30);

    const retention = averageRetentionByTopic(
      [makeCard(['redes', 'redes'], { fsrs: strong }), makeCard(['redes'], { fsrs: weak })],
      NOW,
    );

    expect(retention.get('redes')).toBeCloseTo(
      (libraryRetrievability(strong) + libraryRetrievability(weak)) / 2,
      12,
    );
  });

  it('counts a concept card in the topic of its subtopic', () => {
    const retention = averageRetentionByTopic([makeCard(['so'], { question: null })], NOW);

    expect(retention.has('so')).toBe(true);
  });

  it('averages the cards of the same topic', () => {
    const a = reviewed(10, 5);
    const b = reviewed(3, 9);

    const retention = averageRetentionByTopic(
      [makeCard(['redes'], { fsrs: a }), makeCard(['redes'], { fsrs: b })],
      NOW,
    );

    expect(retention.get('redes')).toBeCloseTo(
      (libraryRetrievability(a) + libraryRetrievability(b)) / 2,
      12,
    );
  });

  it('leaves out a card never reviewed (Q7)', () => {
    const retention = averageRetentionByTopic(
      [makeCard(['redes'], { fsrs: NEVER_REVIEWED }), makeCard(['redes'])],
      NOW,
    );

    expect(retention.get('redes')).toBe(libraryRetrievability(reviewed(10, 5)));
  });

  it('leaves out suspended and derived-suspended cards', () => {
    const retention = averageRetentionByTopic(
      [
        makeCard(['a'], { suspended: true }),
        makeCard(['b'], { question: { annulled: false, outdated: true } }),
        makeCard(['c'], { question: { annulled: true, outdated: false } }),
      ],
      NOW,
    );

    expect(retention.size).toBe(0);
  });

  it('leaves a topic with only new cards out of the map', () => {
    const retention = averageRetentionByTopic([makeCard(['redes'], { fsrs: NEVER_REVIEWED })], NOW);

    expect(retention.has('redes')).toBe(false);
  });
});
