import {
  TRUE_FALSE_KEYS,
  type ConfidenceLevel,
  type QuestionFormat,
  type QuestionOption,
} from './question-types';

export type PracticeResponse =
  { kind: 'answer'; answer: string; confidence: ConfidenceLevel } | { kind: 'blank' };
export type GradedAnswer = {
  answer: string | null;
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
};
export type GradingError = 'annulled' | 'invalid_answer' | 'blank_not_allowed';

/** CA-33, CA-34: blank only on true/false (rule q); a blank stores answer, correct and confidence null. */
export function gradeAnswer(
  question: {
    format: QuestionFormat;
    answerKey: string | null;
    annulled: boolean;
    options: ReadonlyArray<QuestionOption> | null;
  },
  response: PracticeResponse,
): { ok: true; value: GradedAnswer } | { ok: false; error: GradingError } {
  if (question.annulled) return { ok: false, error: 'annulled' };
  if (question.answerKey === null) {
    throw new Error('A question that is not annulled must have an answer key (SPEC-006 CA-45).');
  }

  if (response.kind === 'blank') {
    return question.format === 'true_false'
      ? { ok: true, value: { answer: null, correct: null, confidence: null } }
      : { ok: false, error: 'blank_not_allowed' };
  }

  const validAnswers: ReadonlyArray<string> =
    question.format === 'true_false'
      ? TRUE_FALSE_KEYS
      : (question.options?.map((option) => option.letter) ?? []);
  if (!validAnswers.includes(response.answer)) return { ok: false, error: 'invalid_answer' };

  return {
    ok: true,
    value: {
      answer: response.answer,
      correct: response.answer === question.answerKey,
      confidence: response.confidence,
    },
  };
}

export const MAX_TIME_SPENT_SEC = 10_800;

/** Whole seconds between the form being shown and now; null when negative or above 3 hours (CA-35). */
export function computeTimeSpent(shownAt: Date, now: Date): number | null {
  const seconds = Math.floor((now.getTime() - shownAt.getTime()) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_TIME_SPENT_SEC) return null;
  return seconds;
}
