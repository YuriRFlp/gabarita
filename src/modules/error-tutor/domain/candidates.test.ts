import { describe, expect, it } from 'vitest';
import {
  MAX_TUTORING_QUESTIONS,
  SELECTION_ERROR_MESSAGES,
  selectTutoringCandidates,
  tutoringOutcome,
  validateTutoringSelection,
  type TutoringAnswer,
  type TutoringCandidate,
} from './candidates';

const NOW = new Date('2027-03-10T15:00:00Z');
const NONE = new Set<string>();

function makeAnswer(overrides: Partial<TutoringAnswer> = {}): TutoringAnswer {
  return {
    answerId: 'a1',
    questionId: 'q1',
    answeredAt: new Date('2027-03-01T12:00:00Z'),
    correct: false,
    confidence: 'certain',
    question: { annulled: false, outdated: false, preliminaryKey: false },
    ...overrides,
  };
}

function questionFacts(overrides: Partial<TutoringAnswer['question']>): TutoringAnswer['question'] {
  return { annulled: false, outdated: false, preliminaryKey: false, ...overrides };
}

describe('tutoringOutcome — CA-8: which answers qualify', () => {
  it('qualifies a wrong answer', () => {
    expect(tutoringOutcome(makeAnswer({ correct: false }))).toBe('wrong');
  });

  it('qualifies a blank answer (Q9)', () => {
    expect(tutoringOutcome(makeAnswer({ correct: null, confidence: null }))).toBe('blank');
  });

  it('qualifies a correct answer with guess', () => {
    expect(tutoringOutcome(makeAnswer({ correct: true, confidence: 'guess' }))).toBe(
      'correct_guess',
    );
  });

  it('qualifies a correct answer with doubt', () => {
    expect(tutoringOutcome(makeAnswer({ correct: true, confidence: 'doubt' }))).toBe(
      'correct_doubt',
    );
  });

  it('leaves out a correct answer with certainty', () => {
    expect(tutoringOutcome(makeAnswer({ correct: true, confidence: 'certain' }))).toBeNull();
  });

  it('leaves out a correct answer without confidence', () => {
    expect(tutoringOutcome(makeAnswer({ correct: true, confidence: null }))).toBeNull();
  });

  it('leaves out an annulled question', () => {
    expect(tutoringOutcome(makeAnswer({ question: questionFacts({ annulled: true }) }))).toBeNull();
  });

  it('leaves out an outdated question', () => {
    expect(tutoringOutcome(makeAnswer({ question: questionFacts({ outdated: true }) }))).toBeNull();
  });

  it('leaves out a question of a paper with a preliminary answer key (Q10)', () => {
    expect(
      tutoringOutcome(makeAnswer({ question: questionFacts({ preliminaryKey: true }) })),
    ).toBeNull();
  });
});

describe('selectTutoringCandidates — CA-8: the 30-day window in Brasília', () => {
  it('includes an answer at midnight in Brasília of the first day of the window', () => {
    const answer = makeAnswer({ answeredAt: new Date('2027-02-09T03:00:00Z') });
    expect(selectTutoringCandidates([answer], NONE, NOW)).toHaveLength(1);
  });

  it('leaves out an answer at 23h59 in Brasília of the day before the window', () => {
    const answer = makeAnswer({ answeredAt: new Date('2027-02-09T02:59:00Z') });
    expect(selectTutoringCandidates([answer], NONE, NOW)).toEqual([]);
  });

  it('includes an answer from earlier today', () => {
    const answer = makeAnswer({ answeredAt: new Date('2027-03-10T14:59:00Z') });
    expect(selectTutoringCandidates([answer], NONE, NOW)).toHaveLength(1);
  });

  it('includes an answer from later the same day in Brasília', () => {
    const answer = makeAnswer({ answeredAt: new Date('2027-03-11T02:59:00Z') });
    expect(selectTutoringCandidates([answer], NONE, NOW)).toHaveLength(1);
  });

  it('leaves out an answer dated after today in Brasília', () => {
    const answer = makeAnswer({ answeredAt: new Date('2027-03-11T03:00:00Z') });
    expect(selectTutoringCandidates([answer], NONE, NOW)).toEqual([]);
  });
});

describe('selectTutoringCandidates — CA-8: lines, exclusions and order', () => {
  it('returns the outcome of each qualifying answer', () => {
    const answers = [
      makeAnswer({ answerId: 'a1', questionId: 'q1', correct: false }),
      makeAnswer({ answerId: 'a2', questionId: 'q2', correct: null, confidence: null }),
      makeAnswer({ answerId: 'a3', questionId: 'q3', correct: true, confidence: 'guess' }),
      makeAnswer({ answerId: 'a4', questionId: 'q4', correct: true, confidence: 'doubt' }),
    ];
    expect(
      selectTutoringCandidates(answers, NONE, NOW).map((candidate) => candidate.outcome),
    ).toEqual(['wrong', 'blank', 'correct_guess', 'correct_doubt']);
  });

  it('leaves out non qualifying answers', () => {
    const answers = [
      makeAnswer({ questionId: 'q1', correct: true, confidence: 'certain' }),
      makeAnswer({ questionId: 'q2', correct: true, confidence: null }),
      makeAnswer({ questionId: 'q3', question: questionFacts({ annulled: true }) }),
      makeAnswer({ questionId: 'q4', question: questionFacts({ outdated: true }) }),
      makeAnswer({ questionId: 'q5', question: questionFacts({ preliminaryKey: true }) }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW)).toEqual([]);
  });

  it('leaves out a question that already has an imported tutoring', () => {
    const answers = [makeAnswer({ questionId: 'q1' }), makeAnswer({ questionId: 'q2' })];
    expect(
      selectTutoringCandidates(answers, new Set(['q1']), NOW).map((c) => c.questionId),
    ).toEqual(['q2']);
  });

  it('keeps one line per question with the latest qualifying answer', () => {
    const answers = [
      makeAnswer({ answerId: 'old', answeredAt: new Date('2027-03-01T12:00:00Z') }),
      makeAnswer({
        answerId: 'new',
        answeredAt: new Date('2027-03-05T12:00:00Z'),
        correct: true,
        confidence: 'doubt',
      }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW)).toEqual<TutoringCandidate[]>([
      {
        questionId: 'q1',
        answerId: 'new',
        answeredAt: new Date('2027-03-05T12:00:00Z'),
        outcome: 'correct_doubt',
      },
    ]);
  });

  it('keeps an earlier qualifying answer when the latest is a correct answer with certainty', () => {
    const answers = [
      makeAnswer({ answerId: 'wrong', answeredAt: new Date('2027-03-01T12:00:00Z') }),
      makeAnswer({
        answerId: 'certain',
        answeredAt: new Date('2027-03-05T12:00:00Z'),
        correct: true,
        confidence: 'certain',
      }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW).map((c) => c.answerId)).toEqual(['wrong']);
  });

  it('ignores a qualifying answer of the same question from before the window', () => {
    const answers = [
      makeAnswer({ answerId: 'outside', answeredAt: new Date('2027-01-01T12:00:00Z') }),
      makeAnswer({ answerId: 'inside', answeredAt: new Date('2027-03-01T12:00:00Z') }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW).map((c) => c.answerId)).toEqual(['inside']);
  });

  it('breaks a tie between answers of the same question at the same instant by answer id', () => {
    const at = new Date('2027-03-01T12:00:00Z');
    const answers = [
      makeAnswer({ answerId: 'b', answeredAt: at }),
      makeAnswer({ answerId: 'a', answeredAt: at }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW).map((c) => c.answerId)).toEqual(['b']);
  });

  it('orders from the most recent to the oldest, ties by question id', () => {
    const at = new Date('2027-03-02T12:00:00Z');
    const answers = [
      makeAnswer({
        answerId: 'a1',
        questionId: 'q-old',
        answeredAt: new Date('2027-02-20T12:00:00Z'),
      }),
      makeAnswer({ answerId: 'a2', questionId: 'q-b', answeredAt: at }),
      makeAnswer({ answerId: 'a3', questionId: 'q-a', answeredAt: at }),
      makeAnswer({
        answerId: 'a4',
        questionId: 'q-new',
        answeredAt: new Date('2027-03-09T12:00:00Z'),
      }),
    ];
    expect(selectTutoringCandidates(answers, NONE, NOW).map((c) => c.questionId)).toEqual([
      'q-new',
      'q-a',
      'q-b',
      'q-old',
    ]);
  });
});

function candidate(questionId: string): TutoringCandidate {
  return {
    questionId,
    answerId: `answer-${questionId}`,
    answeredAt: new Date('2027-03-01T12:00:00Z'),
    outcome: 'wrong',
  };
}

const CANDIDATES = Array.from({ length: 12 }, (_, index) => candidate(`q${index + 1}`));

describe('validateTutoringSelection — CA-9', () => {
  it('rejects an empty selection', () => {
    expect(validateTutoringSelection([], CANDIDATES)).toEqual({ ok: false, error: 'empty' });
  });

  it('rejects 11 questions', () => {
    const ids = CANDIDATES.slice(0, 11).map((c) => c.questionId);
    expect(validateTutoringSelection(ids, CANDIDATES)).toEqual({ ok: false, error: 'too_many' });
  });

  it('accepts 10 questions in the chosen order', () => {
    const ids = CANDIDATES.slice(0, MAX_TUTORING_QUESTIONS)
      .map((c) => c.questionId)
      .reverse();
    const result = validateTutoringSelection(ids, CANDIDATES);
    expect(result.ok && result.value.map((c) => c.questionId)).toEqual(ids);
  });

  it('rejects a question that is not a candidate', () => {
    expect(validateTutoringSelection(['q1', 'other-account'], CANDIDATES)).toEqual({
      ok: false,
      error: 'unavailable',
    });
  });

  it('counts a repeated id once', () => {
    const ids = [...CANDIDATES.slice(0, 10).map((c) => c.questionId), 'q1', 'q2'];
    const result = validateTutoringSelection(ids, CANDIDATES);
    expect(result.ok && result.value).toHaveLength(10);
  });

  it('has the messages of the spec', () => {
    expect(SELECTION_ERROR_MESSAGES).toEqual({
      empty: 'Escolha pelo menos 1 questão.',
      too_many: 'Escolha até 10 questões.',
      unavailable: 'Uma das questões escolhidas não está mais disponível. Atualize a lista.',
    });
  });
});
