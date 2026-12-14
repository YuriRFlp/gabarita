import type { Review, ReviewCurrent } from '../../src/modules/review/actions/get-review';

// Fictitious content only (ADR-025).

export const CARD_ID = '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11';

export const QUESTION_FRONT: ReviewCurrent['front'] = {
  type: 'question',
  question: {
    id: 'q-1',
    format: 'multiple_choice',
    baseText: 'Texto-base fictício.',
    statement: 'Enunciado fictício sobre redes.',
    options: [
      { letter: 'B', text: 'Alternativa fictícia B' },
      { letter: 'D', text: 'Alternativa fictícia D' },
    ],
  },
  origin: {
    paper: { examBoardId: 'fcc', examBoardName: 'FCC', agency: 'TRT-99', year: 2024 },
    number: 43,
    source: 'past_paper',
    reviewedAt: null,
  },
};

export const QUESTION_REVEALED: NonNullable<ReviewCurrent['revealed']> = {
  back: {
    type: 'question',
    answerKey: 'B',
    commentaryMd: 'Comentário **fictício**.',
    commentaryByAI: true,
    lastAnswer: {
      answer: 'D',
      correct: false,
      confidence: 'doubt',
      answeredAt: new Date('2026-12-12T15:00:00Z'),
    },
  },
  rating: {
    cardId: CARD_ID,
    eventId: '7b2e4d93-1a2f-4c64-8e9f-1e9a7b3c2d22',
    expectedLastReview: '',
    intervals: { 1: '1 min', 2: '6 min', 3: '3 dias', 4: '8 dias' },
  },
};

export function makeCurrent(changes: Partial<ReviewCurrent> = {}): ReviewCurrent {
  return {
    cardId: CARD_ID,
    kind: 'review',
    overdue: false,
    front: QUESTION_FRONT,
    revealed: null,
    ...changes,
  };
}

export function makeReview(changes: Partial<Review> = {}): Review {
  return {
    queue: {
      items: [{ cardId: CARD_ID, kind: 'review', overdue: false }],
      counts: { learning: 0, review: 1, new: 0 },
      newWaiting: 0,
      next: null,
      hasCards: true,
    },
    current: makeCurrent(),
    rated: false,
    ...changes,
  };
}
