import { addDays, calendarDate, type ConfidenceLevel } from '@/modules/questions/domain';

export const MAX_TUTORING_QUESTIONS = 10;
export const TUTORING_WINDOW_DAYS = 30;

export type TutoringOutcome = 'wrong' | 'blank' | 'correct_guess' | 'correct_doubt';

export type TutoringAnswer = {
  answerId: string;
  questionId: string;
  answeredAt: Date;
  /** null for a blank answer (docs/03 § answers). */
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
  question: { annulled: boolean; outdated: boolean; preliminaryKey: boolean };
};

export type TutoringCandidate = {
  questionId: string;
  answerId: string;
  answeredAt: Date;
  outcome: TutoringOutcome;
};

/**
 * Outcome that qualifies an answer for the tutor, or null. Same triggers and exclusions as the
 * automatic card (docs/04 § Criação automática de cartões): a blank counts as not knowing (Q9) and a
 * preliminary answer key stays out until the paper is final (Q10).
 */
export function tutoringOutcome(
  answer: Pick<TutoringAnswer, 'correct' | 'confidence' | 'question'>,
): TutoringOutcome | null {
  const { question } = answer;
  if (question.annulled || question.outdated || question.preliminaryKey) return null;
  if (answer.correct === null) return 'blank';
  if (!answer.correct) return 'wrong';
  if (answer.confidence === 'guess') return 'correct_guess';
  if (answer.confidence === 'doubt') return 'correct_doubt';
  return null;
}

function compareIds(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

function isMoreRecent(a: TutoringCandidate, b: TutoringCandidate): boolean {
  const byTime = a.answeredAt.getTime() - b.answeredAt.getTime();
  return byTime > 0 || (byTime === 0 && compareIds(a.answerId, b.answerId) > 0);
}

/**
 * One line per question with its latest qualifying answer from today and the 29 days before it, in
 * America/Sao_Paulo; newest first, ties by question id.
 */
export function selectTutoringCandidates(
  answers: ReadonlyArray<TutoringAnswer>,
  alreadyTutored: ReadonlySet<string>,
  now: Date,
): ReadonlyArray<TutoringCandidate> {
  const today = calendarDate(now);
  const firstDay = addDays(today, -(TUTORING_WINDOW_DAYS - 1));
  const latest = new Map<string, TutoringCandidate>();
  for (const answer of answers) {
    if (alreadyTutored.has(answer.questionId)) continue;
    const day = calendarDate(answer.answeredAt);
    if (day < firstDay || day > today) continue;
    const outcome = tutoringOutcome(answer);
    if (outcome === null) continue;
    const candidate: TutoringCandidate = {
      questionId: answer.questionId,
      answerId: answer.answerId,
      answeredAt: answer.answeredAt,
      outcome,
    };
    const current = latest.get(answer.questionId);
    if (current === undefined || isMoreRecent(candidate, current)) {
      latest.set(answer.questionId, candidate);
    }
  }
  return [...latest.values()].sort(
    (a, b) =>
      b.answeredAt.getTime() - a.answeredAt.getTime() || compareIds(a.questionId, b.questionId),
  );
}

export type SelectionError = 'empty' | 'too_many' | 'unavailable';

export const SELECTION_ERROR_MESSAGES: Readonly<Record<SelectionError, string>> = {
  empty: 'Escolha pelo menos 1 questão.',
  too_many: `Escolha até ${MAX_TUTORING_QUESTIONS} questões.`,
  unavailable: 'Uma das questões escolhidas não está mais disponível. Atualize a lista.',
};

/** Keeps the chosen order; a repeated id counts once. */
export function validateTutoringSelection(
  questionIds: ReadonlyArray<string>,
  candidates: ReadonlyArray<TutoringCandidate>,
): { ok: true; value: ReadonlyArray<TutoringCandidate> } | { ok: false; error: SelectionError } {
  const chosen = [...new Set(questionIds)];
  if (chosen.length === 0) return { ok: false, error: 'empty' };
  if (chosen.length > MAX_TUTORING_QUESTIONS) return { ok: false, error: 'too_many' };
  const byQuestion = new Map(candidates.map((candidate) => [candidate.questionId, candidate]));
  const value: TutoringCandidate[] = [];
  for (const id of chosen) {
    const candidate = byQuestion.get(id);
    if (candidate === undefined) return { ok: false, error: 'unavailable' };
    value.push(candidate);
  }
  return { ok: true, value };
}
