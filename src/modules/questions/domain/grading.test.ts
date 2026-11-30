import { fictitiousOptions } from '#factories/question-batches';
import { describe, expect, it } from 'vitest';
import { MAX_TIME_SPENT_SEC, computeTimeSpent, gradeAnswer } from './grading';

const multipleChoice = {
  format: 'multiple_choice' as const,
  answerKey: 'B',
  annulled: false,
  options: fictitiousOptions(4),
};
const trueFalse = { format: 'true_false' as const, answerKey: 'C', annulled: false, options: null };

describe('gradeAnswer — CA-33: multiple choice', () => {
  it('grades a correct answer with its confidence', () => {
    expect(
      gradeAnswer(multipleChoice, { kind: 'answer', answer: 'B', confidence: 'certain' }),
    ).toEqual({
      ok: true,
      value: { answer: 'B', correct: true, confidence: 'certain' },
    });
  });

  it('grades a wrong answer', () => {
    expect(
      gradeAnswer(multipleChoice, { kind: 'answer', answer: 'A', confidence: 'guess' }),
    ).toEqual({
      ok: true,
      value: { answer: 'A', correct: false, confidence: 'guess' },
    });
  });

  it('refuses an annulled question', () => {
    const annulled = { ...multipleChoice, annulled: true, answerKey: null };
    expect(gradeAnswer(annulled, { kind: 'answer', answer: 'A', confidence: 'doubt' })).toEqual({
      ok: false,
      error: 'annulled',
    });
  });

  it('refuses a letter that is not an option (E with 4 options)', () => {
    expect(
      gradeAnswer(multipleChoice, { kind: 'answer', answer: 'E', confidence: 'doubt' }),
    ).toEqual({
      ok: false,
      error: 'invalid_answer',
    });
    expect(
      gradeAnswer(
        { ...multipleChoice, options: null },
        { kind: 'answer', answer: 'A', confidence: 'doubt' },
      ),
    ).toEqual({ ok: false, error: 'invalid_answer' });
  });

  it('throws on a question that is not annulled and has no key', () => {
    expect(() =>
      gradeAnswer(
        { ...multipleChoice, answerKey: null },
        { kind: 'answer', answer: 'A', confidence: 'doubt' },
      ),
    ).toThrow();
  });
});

describe('gradeAnswer — CA-34: blank only on true/false', () => {
  it('stores answer, correct and confidence null on true/false', () => {
    expect(gradeAnswer(trueFalse, { kind: 'blank' })).toEqual({
      ok: true,
      value: { answer: null, correct: null, confidence: null },
    });
  });

  it('refuses a blank on multiple choice', () => {
    expect(gradeAnswer(multipleChoice, { kind: 'blank' })).toEqual({
      ok: false,
      error: 'blank_not_allowed',
    });
  });

  it('accepts only C or E on true/false', () => {
    expect(gradeAnswer(trueFalse, { kind: 'answer', answer: 'E', confidence: 'certain' })).toEqual({
      ok: true,
      value: { answer: 'E', correct: false, confidence: 'certain' },
    });
    expect(gradeAnswer(trueFalse, { kind: 'answer', answer: 'A', confidence: 'certain' })).toEqual({
      ok: false,
      error: 'invalid_answer',
    });
  });
});

describe('computeTimeSpent — CA-35', () => {
  const shownAt = new Date('2026-11-20T12:00:00.000Z');
  const after = (ms: number) => new Date(shownAt.getTime() + ms);

  it('counts whole seconds', () => {
    expect(computeTimeSpent(shownAt, after(95_900))).toBe(95);
  });

  it('accepts exactly 3 hours and refuses one second more', () => {
    expect(computeTimeSpent(shownAt, after(MAX_TIME_SPENT_SEC * 1000))).toBe(MAX_TIME_SPENT_SEC);
    expect(computeTimeSpent(shownAt, after((MAX_TIME_SPENT_SEC + 1) * 1000))).toBeNull();
  });

  it('is null when negative or when shownAt is invalid', () => {
    expect(computeTimeSpent(shownAt, after(-1000))).toBeNull();
    expect(computeTimeSpent(new Date('invalid'), shownAt)).toBeNull();
  });
});
