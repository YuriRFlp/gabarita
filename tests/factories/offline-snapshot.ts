import type { OfflineSnapshot } from '../../src/modules/review/actions/offline-snapshot-schema';

// Fictitious content only (ADR-025).

export const USER_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';

const DAY_MS = 86_400_000;

export function cardId(index: number): string {
  return `3f1a0c52-6c1e-4a53-9d8e-${String(index).padStart(12, '0')}`;
}

/** A concept card reviewed ten days ago and due yesterday. */
export function snapshotCard(index: number): OfflineSnapshot['cards'][number] {
  const ago = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
  return {
    card: {
      id: cardId(index),
      type: 'concept',
      questionId: null,
      subtopicId: null,
      suspended: false,
      createdAt: ago(30),
      question: null,
      fsrs: {
        due: ago(1 + 1 / index),
        stability: 10,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 10,
        learningSteps: 0,
        reps: 2,
        lapses: 0,
        state: 2,
        lastReview: ago(11),
      },
    },
    front: { type: 'concept', front: `Frente fictícia ${index}` },
    back: { type: 'concept', text: `Verso fictício ${index}` },
  };
}

export function makeSnapshot(cards = 3, changes: Partial<OfflineSnapshot> = {}): OfflineSnapshot {
  return {
    version: 2,
    userId: USER_ID,
    generatedAt: '2026-12-15T11:40:00.000Z',
    settings: { desiredRetention: 0.9, newCardsPerDay: 20, examDate: null },
    todayNewLogs: [],
    cards: Array.from({ length: cards }, (_, index) => snapshotCard(index + 1)),
    ...changes,
  };
}
