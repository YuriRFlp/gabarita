import {
  AI_CONTENT_SOURCES,
  type ContentSource,
  type GeneratedRequest,
  type ImportContext,
} from './question-types';

/** Rule r: 5 questions by default, 1 to 10 per request (CA-23). */
export const DEFAULT_GENERATED_QUANTITY = 5;
export const MIN_GENERATED_QUANTITY = 1;
export const MAX_GENERATED_QUANTITY = 10;

export type GeneratedRequestIssue =
  'unknown_topic' | 'general_topic' | 'unknown_subtopic' | 'unknown_exam_board' | 'quantity_range';

/** Coherence of a generation request against the taxonomy and the boards (technical topics only). */
export function validateGeneratedRequest(
  request: GeneratedRequest,
  ctx: Pick<ImportContext, 'examBoards' | 'topics'>,
):
  | { ok: true; value: GeneratedRequest }
  | { ok: false; issues: ReadonlyArray<GeneratedRequestIssue> } {
  const issues: GeneratedRequestIssue[] = [];
  const topic = ctx.topics.find((candidate) => candidate.id === request.topicId);
  if (!topic) issues.push('unknown_topic');
  else if (topic.category === 'general') issues.push('general_topic');
  else if (
    request.subtopicId !== null &&
    !topic.subtopics.some((subtopic) => subtopic.id === request.subtopicId)
  ) {
    issues.push('unknown_subtopic');
  }
  if (!ctx.examBoards.some((board) => board.id === request.examBoardId)) {
    issues.push('unknown_exam_board');
  }
  if (
    !Number.isInteger(request.quantity) ||
    request.quantity < MIN_GENERATED_QUANTITY ||
    request.quantity > MAX_GENERATED_QUANTITY
  ) {
    issues.push('quantity_range');
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: request };
}

const GENERATED_REQUEST_MESSAGES: Record<GeneratedRequestIssue, string> = {
  unknown_topic: 'Escolha um assunto da lista.',
  general_topic: 'Assuntos gerais ficam para uma versão futura.',
  unknown_subtopic: 'Escolha um subtópico do assunto escolhido, ou "Qualquer".',
  unknown_exam_board: 'Escolha uma banca da lista.',
  quantity_range: `Peça de ${MIN_GENERATED_QUANTITY} a ${MAX_GENERATED_QUANTITY} questões.`,
};

export function describeGeneratedRequestIssue(issue: GeneratedRequestIssue): string {
  return GENERATED_REQUEST_MESSAGES[issue];
}

export type GeneratedReviewError = 'not_generated' | 'already_reviewed';

/**
 * CA-27, for both "Marcar como revisada" and "Excluir": only AI questions still unreviewed. A
 * reviewed one is not deleted (it may already have answers) and is not reviewed twice.
 */
export function decideGeneratedReview(question: {
  source: ContentSource;
  reviewedAt: Date | null;
}): { ok: true } | { ok: false; error: GeneratedReviewError } {
  if (!AI_CONTENT_SOURCES.some((source) => source === question.source)) {
    return { ok: false, error: 'not_generated' };
  }
  if (question.reviewedAt !== null) return { ok: false, error: 'already_reviewed' };
  return { ok: true };
}
