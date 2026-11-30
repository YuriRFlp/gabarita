import { z } from 'zod';
import {
  CONFIDENCE_LEVELS,
  OPTION_LETTERS,
  PRACTICE_LAYERS,
  calendarYear,
  type PracticeLayer,
  type PracticeResponse,
} from '../domain';

export const MIN_PRACTICE_YEAR = 2000;

export type PracticeQueryWarning =
  'unknown_topic' | 'general_topic' | 'unknown_exam_board' | 'unknown_layer' | 'invalid_since';

/** Invalid values become undefined plus a warning, never an error (CA-39). */
export type PracticeQuery = {
  topicId: string | undefined;
  examBoardIds: ReadonlyArray<string> | undefined;
  layer: PracticeLayer | undefined;
  sinceYear: number | undefined;
  /** ?answer=<answers.id>: show the correction of that answer. */
  answerId: string | undefined;
  warnings: ReadonlyArray<PracticeQueryWarning>;
};

export type PracticeQueryContext = {
  topics: ReadonlyArray<{ id: string; category: 'specific' | 'general' }>;
  examBoardIds: ReadonlyArray<string>;
  now: Date;
};

const PRACTICE_QUERY_WARNINGS: Record<PracticeQueryWarning, string> = {
  unknown_topic: 'O assunto informado não existe; escolha um assunto da lista.',
  general_topic: 'Assuntos gerais ficam para uma versão futura.',
  unknown_exam_board: 'Uma das bancas informadas não existe e foi ignorada.',
  unknown_layer: 'A camada informada não existe; vale a camada Tribunais.',
  invalid_since: 'O ano de corte precisa estar entre 2000 e o ano atual; o corte foi ignorado.',
};

export function describePracticeQueryWarning(warning: PracticeQueryWarning): string {
  return PRACTICE_QUERY_WARNINGS[warning];
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function boardValues(value: string | string[] | undefined): string[] {
  const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return values
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** ?topic=&board=&layer=&since=&answer= (board repeatable or comma separated). */
export function parsePracticeQuery(
  searchParams: Record<string, string | string[] | undefined>,
  ctx: PracticeQueryContext,
): PracticeQuery {
  const warnings: PracticeQueryWarning[] = [];

  let topicId = single(searchParams.topic)?.trim() || undefined;
  if (topicId !== undefined) {
    const topic = ctx.topics.find((candidate) => candidate.id === topicId);
    if (!topic) warnings.push('unknown_topic');
    else if (topic.category === 'general') warnings.push('general_topic');
    if (topic?.category !== 'specific') topicId = undefined;
  }

  const requestedBoards = boardValues(searchParams.board);
  const knownBoards = [...new Set(requestedBoards.filter((id) => ctx.examBoardIds.includes(id)))];
  if (knownBoards.length < new Set(requestedBoards).size) warnings.push('unknown_exam_board');

  const rawLayer = single(searchParams.layer);
  const layer = z.enum(PRACTICE_LAYERS).safeParse(rawLayer);
  if (rawLayer !== undefined && rawLayer !== '' && !layer.success) warnings.push('unknown_layer');

  const rawSince = single(searchParams.since);
  const since = z.coerce
    .number()
    .int()
    .min(MIN_PRACTICE_YEAR)
    .max(calendarYear(ctx.now))
    .safeParse(rawSince);
  if (rawSince !== undefined && rawSince !== '' && !since.success) warnings.push('invalid_since');

  const answer = z.uuid().safeParse(single(searchParams.answer));

  return {
    topicId,
    examBoardIds: knownBoards.length > 0 ? knownBoards : undefined,
    layer: layer.success ? layer.data : undefined,
    sinceYear: rawSince !== '' && since.success ? since.data : undefined,
    answerId: answer.success ? answer.data : undefined,
    warnings,
  };
}

const filterField = z.string().trim().max(500).optional();

/** The answer form; topic, board, layer and since carry the filter back to the next question. */
export const answerFormSchema = z.object({
  questionId: z.uuid(),
  intent: z.enum(['answer', 'blank']),
  answer: z.enum(OPTION_LETTERS).optional(),
  confidence: z.enum(CONFIDENCE_LEVELS).optional(),
  shownAt: z.iso.datetime({ offset: true }),
  topic: filterField,
  board: filterField,
  layer: filterField,
  since: filterField,
});
export type AnswerForm = z.infer<typeof answerFormSchema>;

export type AnswerFormError = 'missing_answer' | 'missing_confidence';

const ANSWER_FORM_ERRORS: Record<AnswerFormError, string> = {
  missing_answer: 'Escolha uma alternativa.',
  missing_confidence: 'Escolha a confiança',
};

export function describeAnswerFormError(error: AnswerFormError): string {
  return ANSWER_FORM_ERRORS[error];
}

/** "Responder" needs an answer and a confidence; "Deixar em branco" needs neither (CA-33, CA-34). */
export function toPracticeResponse(
  form: Pick<AnswerForm, 'intent' | 'answer' | 'confidence'>,
): { ok: true; value: PracticeResponse } | { ok: false; error: AnswerFormError } {
  if (form.intent === 'blank') return { ok: true, value: { kind: 'blank' } };
  if (form.answer === undefined) return { ok: false, error: 'missing_answer' };
  if (form.confidence === undefined) return { ok: false, error: 'missing_confidence' };
  return { ok: true, value: { kind: 'answer', answer: form.answer, confidence: form.confidence } };
}
