import { z } from 'zod';
import type {
  BatchQuestion,
  FieldLocation,
  GeneratedBatch,
  ImportIssue,
  PaperBatch,
} from '../domain';

const text = (max: number) => z.string().trim().min(1).max(max);

export const MAX_PAPER_QUESTIONS = 200;
export const MAX_GENERATED_QUESTIONS = 10;
export const MAX_RAW_RESPONSE_BYTES = 1_000_000;

const optionSchema = z.strictObject({
  letter: z.enum(['A', 'B', 'C', 'D', 'E']),
  text: text(2_000),
});
const topicRefSchema = z.strictObject({ topic_id: text(60), subtopic: text(200).nullable() });
const questionBase = {
  format: z.enum(['multiple_choice', 'true_false']),
  base_text: text(20_000).nullable(),
  statement: text(10_000),
  options: z.array(optionSchema).max(5).nullable(),
  answer_key: z.string().trim().max(1).nullable(),
  topics: z.array(topicRefSchema).min(1).max(3),
  commentary_md: text(10_000).nullable(),
};
const outdatedSchema = z
  .strictObject({ reason: text(500), replaced_by: text(200), marked_on: z.iso.date() })
  .nullable();

export const paperExtractionSchema = z.strictObject({
  schema_version: z.literal(1),
  paper: z.strictObject({
    exam_board_id: text(30),
    agency: text(80),
    agency_kind: z.enum(['court', 'other']),
    year: z.number().int().min(2000).max(2100),
    position: text(200),
    exam_id: text(30).nullable(),
    source_url: z.url({ protocol: /^https$/ }),
    answer_key_status: z.enum(['preliminary', 'final']),
  }),
  questions: z
    .array(
      z.strictObject({
        ...questionBase,
        number: z.number().int().positive(),
        annulled: z.boolean(),
        outdated: outdatedSchema,
      }),
    )
    .min(1)
    .max(MAX_PAPER_QUESTIONS),
  skipped: z
    .array(
      z.strictObject({
        number: z.number().int().positive(),
        reason: z.enum(['figure', 'general_topic', 'other']),
        note: text(300).nullable(),
      }),
    )
    .max(MAX_PAPER_QUESTIONS),
});

export const generatedQuestionsSchema = z.strictObject({
  schema_version: z.literal(1),
  questions: z.array(z.strictObject(questionBase)).min(1).max(MAX_GENERATED_QUESTIONS),
});

export const pastedResponseFormSchema = z.object({
  requestId: z.uuid(),
  rawResponse: z
    .string()
    .min(1)
    .refine((value) => new TextEncoder().encode(value).length <= MAX_RAW_RESPONSE_BYTES),
  /** Required for paper_extraction (CA-6). */
  expectedCount: z.coerce.number().int().min(1).max(MAX_PAPER_QUESTIONS).optional(),
});

export const confirmImportFormSchema = z.object({
  requestId: z.uuid(),
  sampleChecked: z.literal('on'),
});

export type PayloadParse<T> =
  { ok: true; value: T } | { ok: false; issues: ReadonlyArray<ImportIssue> };

type Path = ReadonlyArray<PropertyKey>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function valueAt(root: unknown, path: Path): { found: boolean; value: unknown } {
  let current: unknown = root;
  for (const key of path) {
    if (Array.isArray(current) && typeof key === 'number' && key < current.length) {
      current = current[key];
    } else if (isRecord(current) && typeof key === 'string' && Object.hasOwn(current, key)) {
      current = current[key];
    } else {
      return { found: false, value: undefined };
    }
  }
  return { found: true, value: current };
}

function locate(root: unknown, path: Path): { location: FieldLocation; rest: Path } {
  const [head, index] = path;
  if (head === 'paper') return { location: { scope: 'paper' }, rest: path.slice(1) };
  if ((head === 'questions' || head === 'skipped') && typeof index === 'number') {
    const number = valueAt(root, [head, index, 'number']).value;
    return {
      location: {
        scope: head === 'questions' ? 'question' : 'skipped',
        index,
        questionNumber: Number.isInteger(number) ? Number(number) : null,
      },
      rest: path.slice(2),
    };
  }
  return { location: { scope: 'root' }, rest: path };
}

function fieldName(rest: Path): string {
  return rest.filter((key): key is string => typeof key === 'string').join('.');
}

function toImportIssues(root: unknown, error: z.ZodError, maxQuestions: number): ImportIssue[] {
  const issues: ImportIssue[] = [];
  for (const issue of error.issues) {
    const path = issue.path;
    if (
      path.length === 1 &&
      path[0] === 'questions' &&
      (issue.code === 'too_small' || issue.code === 'too_big')
    ) {
      issues.push({ kind: 'question_count_limit', min: 1, max: maxQuestions });
      continue;
    }
    if (issue.code === 'unrecognized_keys') {
      const { location } = locate(root, path);
      for (const key of issue.keys) issues.push({ kind: 'unexpected_field', location, key });
      continue;
    }
    const { location, rest } = locate(root, path);
    const missing = !valueAt(root, path).found;
    issues.push({
      kind: missing ? 'missing_field' : 'invalid_field',
      location,
      field: fieldName(rest),
    });
  }
  return issues.sort((a, b) => order(a) - order(b));
}

const SCOPE_ORDER = { root: 0, paper: 1, question: 2, skipped: 3 } as const;

function order(issue: ImportIssue): number {
  if (!('location' in issue)) return 0;
  const { location } = issue;
  const index = 'index' in location ? location.index : 0;
  return SCOPE_ORDER[location.scope] * 1_000 + index;
}

function jsonErrorPosition(error: unknown): number | null {
  const match = error instanceof Error ? /position (\d+)/.exec(error.message) : null;
  return match ? Number(match[1]) : null;
}

function parseRaw<T>(
  raw: string,
  schema: z.ZodType<T>,
  maxQuestions: number,
): PayloadParse<{ data: T }> {
  if (new TextEncoder().encode(raw).length > MAX_RAW_RESPONSE_BYTES) {
    return {
      ok: false,
      issues: [{ kind: 'response_too_large', maxBytes: MAX_RAW_RESPONSE_BYTES }],
    };
  }
  let root: unknown;
  try {
    root = JSON.parse(raw);
  } catch (error) {
    return { ok: false, issues: [{ kind: 'invalid_json', position: jsonErrorPosition(error) }] };
  }
  const parsed = schema.safeParse(root);
  if (!parsed.success)
    return { ok: false, issues: toImportIssues(root, parsed.error, maxQuestions) };
  return { ok: true, value: { data: parsed.data } };
}

type QuestionJson = z.infer<typeof generatedQuestionsSchema>['questions'][number];

function toBatchQuestion(
  question: QuestionJson,
  extra: Pick<BatchQuestion, 'number' | 'annulled' | 'outdated'>,
): BatchQuestion {
  return {
    ...extra,
    format: question.format,
    baseText: question.base_text,
    statement: question.statement,
    options: question.options,
    answerKey: question.answer_key === '' ? null : question.answer_key,
    topics: question.topics.map((topic) => ({
      topicId: topic.topic_id,
      subtopicName: topic.subtopic,
    })),
    commentaryMd: question.commentary_md,
  };
}

/** Size, JSON.parse and the strict schema of a paper extraction, mapped to the domain batch (CA-1 to CA-3, CA-12, CA-61). */
export function parsePaperExtraction(raw: string): PayloadParse<PaperBatch> {
  const result = parseRaw(raw, paperExtractionSchema, MAX_PAPER_QUESTIONS);
  if (!result.ok) return result;
  const { paper, questions, skipped } = result.value.data;
  return {
    ok: true,
    value: {
      paper: {
        examBoardId: paper.exam_board_id,
        agency: paper.agency,
        agencyKind: paper.agency_kind,
        year: paper.year,
        position: paper.position,
        examId: paper.exam_id,
        sourceUrl: paper.source_url,
        answerKeyStatus: paper.answer_key_status,
      },
      questions: questions.map((question) =>
        toBatchQuestion(question, {
          number: question.number,
          annulled: question.annulled,
          outdated: question.outdated && {
            reason: question.outdated.reason,
            replacedBy: question.outdated.replaced_by,
            markedOn: question.outdated.marked_on,
          },
        }),
      ),
      skipped,
    },
  };
}

/** Same as parsePaperExtraction for generated questions (no paper, number, annulled or outdated; CA-24). */
export function parseGeneratedQuestions(raw: string): PayloadParse<GeneratedBatch> {
  const result = parseRaw(raw, generatedQuestionsSchema, MAX_GENERATED_QUESTIONS);
  if (!result.ok) return result;
  return {
    ok: true,
    value: {
      questions: result.value.data.questions.map((question) =>
        toBatchQuestion(question, { number: null, annulled: false, outdated: null }),
      ),
    },
  };
}
