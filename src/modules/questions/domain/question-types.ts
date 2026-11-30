export const QUESTION_FORMATS = ['multiple_choice', 'true_false'] as const;
export const CONTENT_SOURCES = ['past_paper', 'ai_manual', 'ai_api', 'user', 'official'] as const;
export const AI_CONTENT_SOURCES = ['ai_manual', 'ai_api'] as const;
export const AGENCY_KINDS = ['court', 'other'] as const;
export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
export const TRUE_FALSE_KEYS = ['C', 'E'] as const;
export const ANSWER_KEY_STATUSES = ['preliminary', 'final'] as const;
export const CONFIDENCE_LEVELS = ['guess', 'doubt', 'certain'] as const;
export const SKIP_REASONS = ['figure', 'general_topic', 'other'] as const;

export type QuestionFormat = (typeof QUESTION_FORMATS)[number];
export type ContentSource = (typeof CONTENT_SOURCES)[number];
export type AgencyKind = (typeof AGENCY_KINDS)[number];
export type OptionLetter = (typeof OPTION_LETTERS)[number];
export type AnswerKeyStatus = (typeof ANSWER_KEY_STATUSES)[number];
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];
export type SkipReason = (typeof SKIP_REASONS)[number];
export type QuestionOption = { letter: OptionLetter; text: string };

/** Owner's mark on a stored question whose norm was replaced (SPEC-006 § 10); independent from annulled. */
export type OutdatedMark = { reason: string; replacedBy: string; markedAt: Date };
/** The mark as it arrives in a batch: markedOn is a calendar day (YYYY-MM-DD) in America/Sao_Paulo. */
export type BatchOutdated = { reason: string; replacedBy: string; markedOn: string };

/** Parsed by Zod in actions/; the domain checks coherence. Keys mirror the pasted JSON. */
export type BatchQuestion = {
  /** null in generated batches. */
  number: number | null;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  annulled: boolean;
  topics: ReadonlyArray<{ topicId: string; subtopicName: string | null }>;
  commentaryMd: string | null;
  /** Always null in generated batches. */
  outdated: BatchOutdated | null;
};
export type BatchPaper = {
  examBoardId: string;
  agency: string;
  agencyKind: AgencyKind;
  year: number;
  position: string;
  examId: string | null;
  sourceUrl: string;
  answerKeyStatus: AnswerKeyStatus;
};
export type SkippedQuestion = { number: number; reason: SkipReason; note: string | null };
export type PaperBatch = {
  paper: BatchPaper;
  questions: ReadonlyArray<BatchQuestion>;
  skipped: ReadonlyArray<SkippedQuestion>;
};
export type GeneratedBatch = { questions: ReadonlyArray<BatchQuestion> };
export type GeneratedRequest = {
  topicId: string;
  subtopicId: string | null;
  examBoardId: string;
  format: QuestionFormat;
  quantity: number;
};

/** Reference data the validation needs, read once per preview. */
export type ImportContext = {
  examBoards: ReadonlyArray<{ id: string; defaultFormat: QuestionFormat }>;
  exams: ReadonlyArray<{ id: string; examBoardId: string; year: number; court: string }>;
  topics: ReadonlyArray<{
    id: string;
    category: 'specific' | 'general';
    subtopics: ReadonlyArray<{ id: string; name: string }>;
  }>;
};

/** Where a shape problem of the pasted JSON is; questionNumber is the JSON "number" when readable. */
export type FieldLocation =
  | { scope: 'root' }
  | { scope: 'paper' }
  | { scope: 'question' | 'skipped'; index: number; questionNumber: number | null };

type QuestionRef = { index: number; questionNumber: number | null };

export type OutdatedMarkIssue =
  'reason_length' | 'replaced_by_length' | 'future_date' | 'date_too_old';

export type ImportIssue =
  | { kind: 'response_too_large'; maxBytes: number }
  | { kind: 'invalid_json'; position: number | null }
  /** field: JSON keys below the location joined by "." without array indexes, e.g. "outdated.reason". */
  | { kind: 'missing_field' | 'invalid_field'; location: FieldLocation; field: string }
  | { kind: 'unexpected_field'; location: FieldLocation; key: string }
  | { kind: 'question_count_limit'; min: number; max: number }
  | ({ kind: 'answer_key_format' | 'options_shape'; format: QuestionFormat } & QuestionRef)
  | ({ kind: 'annulled_with_key' | 'missing_key' } & QuestionRef)
  | { kind: 'numbering_gap'; missing: ReadonlyArray<number> }
  | { kind: 'numbering_repeated'; repeated: ReadonlyArray<number> }
  | { kind: 'count_mismatch'; expected: number; found: number }
  | ({ kind: 'unknown_topic' | 'general_topic'; topicId: string } & QuestionRef)
  | ({
      kind: 'unknown_subtopic';
      topicId: string;
      name: string;
      valid: ReadonlyArray<string>;
    } & QuestionRef)
  | ({ kind: 'repeated_topic' | 'topic_count' } & QuestionRef)
  | { kind: 'unknown_exam_board' | 'unknown_exam' | 'exam_mismatch' | 'exam_requires_court' }
  /** Display labels: the JSON number, or the position (1-based) when there is none. */
  | { kind: 'duplicate_in_batch'; numbers: ReadonlyArray<number> }
  | ({ kind: 'generated_mismatch'; field: 'format' | 'topic' } & QuestionRef)
  | { kind: 'generated_count'; expected: number; found: number }
  | ({ kind: 'outdated_mark'; problem: OutdatedMarkIssue } & QuestionRef);

export type ImportWarning =
  | ({ kind: 'format_differs_from_board' | 'no_subtopic' } & QuestionRef)
  | { kind: 'possible_exam'; examId: string; court: string; year: number };

/** Ready to insert: subtopic names resolved to ids. */
export type ValidQuestion = Omit<BatchQuestion, 'topics'> & {
  topics: ReadonlyArray<{ topicId: string; subtopicId: string | null }>;
  canonicalContent: string;
};
export type BatchValidation =
  | { ok: true; questions: ReadonlyArray<ValidQuestion>; warnings: ReadonlyArray<ImportWarning> }
  | { ok: false; issues: ReadonlyArray<ImportIssue> };
