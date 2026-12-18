import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../domain';
import {
  deserializeStoredCard,
  offlineSnapshotSchema,
  serializeStoredCard,
  type OfflineSnapshot,
} from './offline-snapshot-schema';

const card: StoredCard = {
  id: '7d1d2b8e-5f5c-4b9e-9a51-2b8f6f0f1a01',
  type: 'question',
  questionId: '0b7f8c1a-2c3d-4e5f-8a9b-0c1d2e3f4a5b',
  subtopicId: null,
  suspended: false,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  fsrs: {
    due: new Date('2026-12-15T11:00:00Z'),
    stability: 10,
    difficulty: 5,
    elapsedDays: 11,
    scheduledDays: 10,
    learningSteps: 0,
    reps: 2,
    lapses: 0,
    state: 2,
    lastReview: new Date('2026-12-04T10:00:00Z'),
  },
  question: { annulled: false, outdated: false },
};

const answeredAt = new Date('2026-12-04T09:59:00Z');

const snapshot: OfflineSnapshot = {
  version: 2,
  userId: '3f0e1d2c-4b5a-4968-8776-655443322110',
  generatedAt: '2026-12-15T12:00:00.000Z',
  settings: { desiredRetention: 0.9, newCardsPerDay: 20, examDate: null },
  todayNewLogs: [{ reviewedAt: '2026-12-15T11:30:00.000Z' }],
  cards: [
    {
      card: serializeStoredCard(card),
      front: {
        type: 'question',
        question: {
          id: '0b7f8c1a-2c3d-4e5f-8a9b-0c1d2e3f4a5b',
          format: 'multiple_choice',
          baseText: null,
          statement: 'Enunciado fictício',
          options: [
            { letter: 'A', text: 'Um' },
            { letter: 'B', text: 'Dois' },
          ],
        },
        origin: {
          paper: { examBoardId: 'fcc', examBoardName: 'FCC', agency: 'TRT-99', year: 2024 },
          number: 12,
          source: 'past_paper',
          reviewedAt: null,
        },
      },
      back: {
        type: 'question',
        answerKey: 'B',
        commentaryMd: null,
        commentaryByAI: false,
        lastAnswer: { answer: 'A', correct: false, confidence: 'doubt', answeredAt },
      },
    },
    {
      card: serializeStoredCard({ ...card, id: crypto.randomUUID(), type: 'concept' }),
      front: { type: 'concept', front: 'Frente' },
      back: { type: 'concept', text: 'Verso' },
    },
  ],
};

const overJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('SPEC-021 — offlineSnapshotSchema', () => {
  it('reads back what the server sends over JSON, with the dates of the back as Date', () => {
    const parsed = offlineSnapshotSchema.parse(overJson(snapshot));

    expect(parsed).toEqual(snapshot);
    const back = parsed.cards[0]?.back;
    expect(back?.type === 'question' && back.lastAnswer?.answeredAt).toEqual(answeredAt);
  });

  it('reads back a snapshot already parsed, as IndexedDB returns it', () => {
    expect(offlineSnapshotSchema.parse(offlineSnapshotSchema.parse(overJson(snapshot)))).toEqual(
      snapshot,
    );
  });

  it('refuses a snapshot of another version', () => {
    expect(offlineSnapshotSchema.safeParse(overJson({ ...snapshot, version: 1 })).success).toBe(
      false,
    );
  });

  it('SPEC-019 CA-18 — accepts an exam date or none', () => {
    const dated = { ...snapshot, settings: { ...snapshot.settings, examDate: '2027-03-10' } };

    expect(offlineSnapshotSchema.parse(overJson(dated)).settings.examDate).toBe('2027-03-10');
    expect(offlineSnapshotSchema.parse(overJson(snapshot)).settings.examDate).toBeNull();
  });

  it.each([['10/03/2027'], ['2027-03-10T00:00:00Z'], [undefined]])(
    'SPEC-019 CA-18 — refuses the exam date %s',
    (examDate) => {
      const value = { ...snapshot, settings: { ...snapshot.settings, examDate } };

      expect(offlineSnapshotSchema.safeParse(overJson(value)).success).toBe(false);
    },
  );

  it.each([
    ['an extra field', { ...snapshot, email: 'x@y.z' }],
    ['a userId that is not a uuid', { ...snapshot, userId: 'u1' }],
    ['a generatedAt without an offset', { ...snapshot, generatedAt: '2026-12-15T12:00:00' }],
    [
      'a retention out of range',
      { ...snapshot, settings: { ...snapshot.settings, desiredRetention: 2 } },
    ],
    [
      'a card with an unknown state',
      {
        ...snapshot,
        cards: [{ ...snapshot.cards[0], card: { ...snapshot.cards[0]?.card, fsrs: { state: 7 } } }],
      },
    ],
  ])('refuses %s', (_case, value) => {
    expect(offlineSnapshotSchema.safeParse(overJson(value)).success).toBe(false);
  });

  it('serializes a stored card and reads it back unchanged', () => {
    expect(deserializeStoredCard(serializeStoredCard(card))).toEqual(card);
    expect(
      deserializeStoredCard(
        serializeStoredCard({ ...card, fsrs: { ...card.fsrs, lastReview: null } }),
      ).fsrs.lastReview,
    ).toBeNull();
  });
});
