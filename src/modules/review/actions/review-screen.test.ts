import { describe, expect, it } from 'vitest';
import type { QuestionCardContent } from '../data/review-repository';
import { previewIntervals, type StoredCard } from '../domain';
import { toRatingPanel, toReviewBack, toReviewFront } from './review-screen';

const question: QuestionCardContent = {
  type: 'question',
  id: 'q-1',
  format: 'true_false',
  baseText: null,
  statement: 'Enunciado fictício',
  options: null,
  answerKey: 'C',
  commentaryMd: 'Comentário',
  commentarySource: 'ai_manual',
  source: 'past_paper',
  reviewedAt: null,
  number: 3,
  paper: null,
};

const NOW = new Date('2026-12-15T12:00:00Z');

const card: StoredCard = {
  id: 'card-1',
  type: 'question',
  questionId: 'q-1',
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

describe('review screen assembly', () => {
  it('keeps the answer key and the commentary out of the front', () => {
    const front = toReviewFront(question);

    expect(front).toEqual({
      type: 'question',
      question: {
        id: 'q-1',
        format: 'true_false',
        baseText: null,
        statement: 'Enunciado fictício',
        options: null,
      },
      origin: { paper: null, number: 3, source: 'past_paper', reviewedAt: null },
    });
    expect(JSON.stringify(front)).not.toContain('Comentário');
  });

  it('puts the key, the commentary marked as AI and the last answer on the back', () => {
    const lastAnswer = {
      answer: 'E',
      correct: false,
      confidence: 'doubt' as const,
      answeredAt: NOW,
    };

    expect(toReviewBack(question, lastAnswer)).toEqual({
      type: 'question',
      answerKey: 'C',
      commentaryMd: 'Comentário',
      commentaryByAI: true,
      lastAnswer,
    });
    expect(toReviewBack({ ...question, commentarySource: 'official' }, null)).toMatchObject({
      commentaryByAI: false,
      lastAnswer: null,
    });
  });

  it('builds the concept front and back', () => {
    const concept = { type: 'concept' as const, front: 'Frente', back: 'Verso' };

    expect(toReviewFront(concept)).toEqual({ type: 'concept', front: 'Frente' });
    expect(toReviewBack(concept, null)).toEqual({ type: 'concept', text: 'Verso' });
  });

  it('builds the rating panel with the base of the card and the intervals at now', () => {
    const preview = previewIntervals(card.id, card.fsrs, NOW, {
      desiredRetention: 0.9,
      examDate: null,
    });

    expect(toRatingPanel(card, NOW, { desiredRetention: 0.9, examDate: null }, 'event-1')).toEqual({
      cardId: 'card-1',
      eventId: 'event-1',
      expectedLastReview: '2026-12-04T10:00:00.000Z',
      intervals: {
        1: preview[1].label,
        2: preview[2].label,
        3: preview[3].label,
        4: preview[4].label,
      },
    });
  });

  it('leaves the base empty for a card never reviewed', () => {
    const fresh = { ...card, fsrs: { ...card.fsrs, state: 0 as const, lastReview: null } };

    expect(
      toRatingPanel(fresh, NOW, { desiredRetention: 0.9, examDate: null }, 'e').expectedLastReview,
    ).toBe('');
  });
});
