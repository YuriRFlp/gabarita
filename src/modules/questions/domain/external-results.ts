import { calendarDate, OLDEST_ALLOWED_DATE } from './calendar';

export const MAX_EXTERNAL_QUESTION_COUNT = 500;
export const MAX_PLATFORM_LENGTH = 80;

export type ExternalResultInput = {
  topicId: string;
  /** null = not informed. */
  examBoardId: string | null;
  /** Free text, trimmed; null when empty. */
  platform: string | null;
  questionCount: number;
  correctCount: number;
  /** How many of the correct answers were guesses. */
  guessedCorrectCount: number;
  /** YYYY-MM-DD, calendar day in America/Sao_Paulo. */
  answeredOn: string;
};

export type ExternalResultField = keyof ExternalResultInput;

export type ExternalResultIssue =
  | { kind: 'unknown_topic' | 'general_topic' | 'unknown_exam_board' }
  | { kind: 'question_count_range' }
  | { kind: 'negative_count'; field: 'correctCount' | 'guessedCorrectCount' }
  | { kind: 'correct_exceeds_count' | 'guessed_exceeds_correct' }
  | { kind: 'future_date' | 'date_too_old' }
  | { kind: 'platform_too_long' };

/** Coherence of an external result (shape is Zod's job); "future" is judged in America/Sao_Paulo (CA-54). */
export function validateExternalResult(
  input: ExternalResultInput,
  ctx: {
    topics: ReadonlyArray<{ id: string; category: 'specific' | 'general' }>;
    examBoardIds: ReadonlyArray<string>;
  },
  now: Date,
):
  | { ok: true; value: ExternalResultInput }
  | { ok: false; issues: ReadonlyArray<ExternalResultIssue> } {
  const platform = input.platform?.trim() || null;
  const issues: ExternalResultIssue[] = [];

  const topic = ctx.topics.find((candidate) => candidate.id === input.topicId);
  if (!topic) issues.push({ kind: 'unknown_topic' });
  else if (topic.category === 'general') issues.push({ kind: 'general_topic' });
  if (input.examBoardId !== null && !ctx.examBoardIds.includes(input.examBoardId)) {
    issues.push({ kind: 'unknown_exam_board' });
  }
  if (platform !== null && platform.length > MAX_PLATFORM_LENGTH)
    issues.push({ kind: 'platform_too_long' });

  if (input.questionCount < 1 || input.questionCount > MAX_EXTERNAL_QUESTION_COUNT) {
    issues.push({ kind: 'question_count_range' });
  }
  if (input.correctCount < 0) issues.push({ kind: 'negative_count', field: 'correctCount' });
  else if (input.correctCount > input.questionCount) issues.push({ kind: 'correct_exceeds_count' });
  if (input.guessedCorrectCount < 0) {
    issues.push({ kind: 'negative_count', field: 'guessedCorrectCount' });
  } else if (input.guessedCorrectCount > input.correctCount) {
    issues.push({ kind: 'guessed_exceeds_correct' });
  }

  if (input.answeredOn > calendarDate(now)) issues.push({ kind: 'future_date' });
  else if (input.answeredOn < OLDEST_ALLOWED_DATE) issues.push({ kind: 'date_too_old' });

  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: { ...input, platform } };
}

/** Mirrors v_topic_performance: firm correct = correct − guessed correct (docs/04 § Domínio). */
export function externalFirmCorrect(
  result: Pick<ExternalResultInput, 'correctCount' | 'guessedCorrectCount'>,
): number {
  return result.correctCount - result.guessedCorrectCount;
}

function issueField(issue: ExternalResultIssue): ExternalResultField {
  switch (issue.kind) {
    case 'unknown_topic':
    case 'general_topic':
      return 'topicId';
    case 'unknown_exam_board':
      return 'examBoardId';
    case 'platform_too_long':
      return 'platform';
    case 'question_count_range':
      return 'questionCount';
    case 'negative_count':
      return issue.field;
    case 'correct_exceeds_count':
      return 'correctCount';
    case 'guessed_exceeds_correct':
      return 'guessedCorrectCount';
    case 'future_date':
    case 'date_too_old':
      return 'answeredOn';
  }
}

const ISSUE_MESSAGES: Record<ExternalResultIssue['kind'], string> = {
  unknown_topic: 'Escolha um assunto da lista.',
  general_topic: 'Assuntos gerais ficam para uma versão futura.',
  unknown_exam_board: 'Escolha uma banca da lista.',
  platform_too_long: `A plataforma tem no máximo ${MAX_PLATFORM_LENGTH} caracteres.`,
  question_count_range: `Informe de 1 a ${MAX_EXTERNAL_QUESTION_COUNT} questões.`,
  negative_count: 'O número não pode ser negativo.',
  correct_exceeds_count: 'Os acertos não podem passar da quantidade.',
  guessed_exceeds_correct: 'Os acertos no chute não podem passar dos acertos.',
  future_date: 'A data não pode estar no futuro.',
  date_too_old: 'A data não pode ser anterior a 01/01/2000.',
};

/** One message per form field, in Portuguese; the first issue of a field wins. */
export function describeExternalResultIssues(
  issues: ReadonlyArray<ExternalResultIssue>,
): Partial<Record<ExternalResultField, string>> {
  const messages: Partial<Record<ExternalResultField, string>> = {};
  for (const issue of issues) messages[issueField(issue)] ??= ISSUE_MESSAGES[issue.kind];
  return messages;
}
