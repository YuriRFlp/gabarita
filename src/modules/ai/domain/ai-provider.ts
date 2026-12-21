export const AI_MODES = ['off', 'manual', 'api'] as const;
export const AI_REQUEST_TYPES = [
  'summary',
  'questions',
  'essay_grading',
  'classification',
  'cards',
  'paper_extraction',
  'error_tutoring',
] as const;
export const AI_REQUEST_STATUSES = ['awaiting_response', 'imported', 'discarded'] as const;

export type AIMode = (typeof AI_MODES)[number];
export type AIRequestType = (typeof AI_REQUEST_TYPES)[number];
export type AIRequestStatus = (typeof AI_REQUEST_STATUSES)[number];

/** Lists carry ids in a chosen order, e.g. the tutor's question_ids (SPEC-018). */
export type AIRequestReferenceValue = string | number | null | ReadonlyArray<string>;
export type AIRequestInput = {
  type: AIRequestType;
  prompt: string;
  reference: Readonly<Record<string, AIRequestReferenceValue>>;
};
export type AIRequestStarted =
  | { ok: true; delivery: 'manual'; requestId: string; prompt: string }
  | { ok: false; error: 'ai_off' | 'api_not_available' | 'write_failed' };

/** ADR-002: every AI feature goes through this interface; the mode picks the implementation. */
export interface AIProvider {
  readonly mode: AIMode;
  start(input: AIRequestInput): Promise<AIRequestStarted>;
}

export const DEFAULT_AI_MODE: AIMode = 'manual';

/** settings.ai_mode, or manual when the user has no settings row (SPEC-006 § 3). */
export function resolveAIMode(stored: AIMode | null): AIMode {
  return stored ?? DEFAULT_AI_MODE;
}
