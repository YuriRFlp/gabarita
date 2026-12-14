import { describe, expect, it } from 'vitest';
import {
  answerCardFacts,
  decideQuestionCard,
  planPendingCards,
  type AnsweredQuestion,
  type CardAnswer,
  type QuestionCardFacts,
} from './card-creation';

function makeFacts(overrides: Partial<QuestionCardFacts> = {}): QuestionCardFacts {
  return {
    questionId: 'q1',
    source: 'past_paper',
    annulled: false,
    outdated: false,
    answerKeyStatus: 'final',
    hasCard: false,
    lastAnsweredAt: new Date('2026-12-15T12:00:00Z'),
    wrongCount: 0,
    blankCount: 0,
    correctGuessCount: 0,
    correctDoubtCount: 0,
    correctCertainCount: 0,
    ...overrides,
  };
}

describe('decideQuestionCard — CA-1: triggers on a valid question without a card', () => {
  it('creates a card for a wrong answer', () => {
    expect(decideQuestionCard(makeFacts({ wrongCount: 1 }))).toEqual({ create: true });
  });

  it('creates a card for a correct answer with guess', () => {
    expect(decideQuestionCard(makeFacts({ correctGuessCount: 1 }))).toEqual({ create: true });
  });

  it('creates a card for a correct answer with doubt', () => {
    expect(decideQuestionCard(makeFacts({ correctDoubtCount: 1 }))).toEqual({ create: true });
  });

  it('does not create a card for a correct answer with certainty', () => {
    expect(decideQuestionCard(makeFacts({ correctCertainCount: 1 }))).toEqual({
      create: false,
      reason: 'no_trigger',
    });
  });

  it('creates a card when one of several answers is wrong and the others are certain', () => {
    expect(decideQuestionCard(makeFacts({ wrongCount: 1, correctCertainCount: 3 }))).toEqual({
      create: true,
    });
  });

  it('creates a card for a blank answer (Q4)', () => {
    expect(decideQuestionCard(makeFacts({ blankCount: 1 }))).toEqual({ create: true });
  });

  it('creates a card for a question without a paper', () => {
    expect(decideQuestionCard(makeFacts({ answerKeyStatus: null, wrongCount: 1 }))).toEqual({
      create: true,
    });
  });
});

describe('decideQuestionCard — CA-2: blocked questions with a wrong answer', () => {
  it('does not create a card for an annulled question', () => {
    expect(decideQuestionCard(makeFacts({ wrongCount: 1, annulled: true }))).toEqual({
      create: false,
      reason: 'annulled',
    });
  });

  it('does not create a card for an outdated question', () => {
    expect(decideQuestionCard(makeFacts({ wrongCount: 1, outdated: true }))).toEqual({
      create: false,
      reason: 'outdated',
    });
  });

  it('does not create a card while the answer key is preliminary', () => {
    expect(
      decideQuestionCard(makeFacts({ wrongCount: 1, answerKeyStatus: 'preliminary' })),
    ).toEqual({ create: false, reason: 'preliminary_key' });
  });

  it('does not duplicate a card that already exists', () => {
    expect(decideQuestionCard(makeFacts({ wrongCount: 1, hasCard: true }))).toEqual({
      create: false,
      reason: 'card_exists',
    });
  });

  it('reports annulled when the question is annulled and outdated', () => {
    expect(
      decideQuestionCard(makeFacts({ wrongCount: 1, annulled: true, outdated: true })),
    ).toEqual({ create: false, reason: 'annulled' });
  });

  it('reports no_trigger for a certain answer even when a card exists', () => {
    expect(decideQuestionCard(makeFacts({ correctCertainCount: 1, hasCard: true }))).toEqual({
      create: false,
      reason: 'no_trigger',
    });
  });
});

describe('planPendingCards — CA-7', () => {
  it('orders the cards by last answer, then question id', () => {
    const candidates = [
      makeFacts({ questionId: 'q3', wrongCount: 1, lastAnsweredAt: new Date('2026-12-10T10:00Z') }),
      makeFacts({ questionId: 'q2', wrongCount: 1, lastAnsweredAt: new Date('2026-12-01T10:00Z') }),
      makeFacts({ questionId: 'q1', wrongCount: 1, lastAnsweredAt: new Date('2026-12-10T10:00Z') }),
    ];

    expect(planPendingCards(candidates).map((card) => card.questionId)).toEqual(['q2', 'q1', 'q3']);
  });

  it('keeps only the candidates that get a card, with their source', () => {
    const candidates = [
      makeFacts({ questionId: 'wrong', wrongCount: 1, source: 'ai_manual' }),
      makeFacts({ questionId: 'certain', correctCertainCount: 2 }),
      makeFacts({ questionId: 'outdated', wrongCount: 1, outdated: true }),
      makeFacts({ questionId: 'preliminary', wrongCount: 1, answerKeyStatus: 'preliminary' }),
    ];

    expect(planPendingCards(candidates)).toEqual([{ questionId: 'wrong', source: 'ai_manual' }]);
  });

  it('plans nothing for an empty list', () => {
    expect(planPendingCards([])).toEqual([]);
  });

  it('gives the same order for the same input in any order', () => {
    const a = makeFacts({ questionId: 'a', wrongCount: 1 });
    const b = makeFacts({ questionId: 'b', blankCount: 1 });

    expect(planPendingCards([b, a])).toEqual(planPendingCards([a, b]));
  });
});

describe('answerCardFacts', () => {
  const question: AnsweredQuestion = {
    id: 'q1',
    source: 'past_paper',
    annulled: false,
    outdated: false,
    answerKeyStatus: null,
  };
  const answeredAt = new Date('2026-12-15T12:00:00Z');
  const decide = (answer: Pick<CardAnswer, 'correct' | 'confidence'>) =>
    decideQuestionCard(answerCardFacts(question, { ...answer, answeredAt }));

  it.each([
    ['wrong', false, 'certain'],
    ['blank', null, null],
    ['correct with guess', true, 'guess'],
    ['correct with doubt', true, 'doubt'],
  ] as const)('asks for a card when the answer is %s', (_name, correct, confidence) => {
    expect(decide({ correct, confidence })).toEqual({ create: true });
  });

  it.each([
    ['with certainty', 'certain'],
    ['without a recorded confidence', null],
  ] as const)('asks for no card when the answer is correct %s', (_name, confidence) => {
    expect(decide({ correct: true, confidence })).toEqual({ create: false, reason: 'no_trigger' });
  });
});
