// Zod is the source of the exam_paper 1.1 file format (ADR-023). Relative imports carry the
// extension because scripts/question-bank loads this file with Node's type stripping.
import { z } from 'zod';
import type { ExamPaperFile } from '../domain/exam-paper-file';

const text = (max: number) => z.string().trim().min(1).max(max);
const anyText = z.string().nullable().optional();
const letter = z.enum(['A', 'B', 'C', 'D', 'E']);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

const fileTopic = z.strictObject({
  topic_id: text(60),
  subtopic: text(200).nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
});

const fileQuestion = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+-q\d{3}$/),
  number: z.number().int().positive(),
  section: z.string(),
  subject: anyText,
  stimulus_id: z.string().nullable().optional(),
  command: text(20_000).nullable().optional(),
  statement: text(10_000),
  options: z
    .array(z.strictObject({ key: letter, text: text(2_000) }))
    .max(5)
    .nullable()
    .optional(),
  answer: letter.nullable(),
  status: z.enum(['valida', 'anulada']),
  status_note: anyText,
  answer_changed_from: anyText,
  language: z.enum(['pt', 'en', 'es']).optional(),
  has_table: z.boolean().optional(),
  has_code: z.boolean().optional(),
  has_figure: z.boolean().optional(),
  figures: z.array(z.strictObject({ file: z.string(), description: z.string() })).optional(),
  page: z.number().int().nullable().optional(),
  topic_ids: z.array(z.string()).optional(),
  review: anyText,
  duplicate_of: anyText,
  topics: z.array(fileTopic).max(3),
  needs_manual_check: text(500).nullable(),
  outdated: z
    .strictObject({ reason: text(500), replaced_by: text(200), marked_on: z.iso.date() })
    .nullable(),
});

const stimulus = z.strictObject({
  id: z.string(),
  title: anyText,
  text: text(20_000),
  source: anyText,
  language: z.enum(['pt', 'en', 'es']).optional(),
});

export const examPaperFileSchema = z
  .strictObject({
    schema_version: z.literal('1.1'),
    id: slug,
    agency_kind: z.enum(['court', 'other']),
    court_id: z.string(),
    court: text(80),
    justice_branch: z.string().optional(),
    state: z.string().nullable().optional(),
    year: z.number().int().min(2000).max(2100),
    applied_on: anyText,
    exam_board: text(80),
    notice: anyText,
    taxonomy_edition: z.boolean().optional(),
    level: z.enum(['analista', 'tecnico']),
    position: text(200),
    specialty: text(200).nullable().optional(),
    position_code: anyText,
    booklets: z.array(z.record(z.string(), z.unknown())).optional(),
    format: z.enum(['multiple_choice', 'true_false']),
    options_per_question: z.number().int().nullable().optional(),
    sections: z.array(z.record(z.string(), z.unknown())).optional(),
    answer_key: z.strictObject({
      status: z.enum(['definitivo', 'preliminar']),
      published_on: anyText,
      note: anyText,
    }),
    essay: z.record(z.string(), z.unknown()).nullable().optional(),
    sources: z.array(
      z.strictObject({ file: z.string(), kind: z.string(), url: z.string().nullable().optional() }),
    ),
    notes: z.array(z.string()).optional(),
    stimuli: z.array(stimulus),
    questions: z.array(fileQuestion).min(1).max(200),
  })
  .superRefine((file, ctx) => {
    const stimulusIds = new Set(file.stimuli.map((candidate) => candidate.id));
    file.questions.forEach((question, index) => {
      if (question.stimulus_id && !stimulusIds.has(question.stimulus_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', index, 'stimulus_id'],
          message: 'texto-base inexistente',
        });
      }
    });
  });

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  return path.reduce<string>((joined, key) => {
    if (typeof key === 'number') return `${joined}[${key}]`;
    return joined === '' ? String(key) : `${joined}.${String(key)}`;
  }, '');
}

type RawFile = z.infer<typeof examPaperFileSchema>;

function toDomain(file: RawFile): ExamPaperFile {
  return {
    schemaVersion: file.schema_version,
    id: file.id,
    agencyKind: file.agency_kind,
    courtId: file.court_id,
    court: file.court,
    year: file.year,
    examBoard: file.exam_board,
    position: file.position,
    specialty: file.specialty ?? null,
    format: file.format,
    taxonomyEdition: file.taxonomy_edition ?? false,
    answerKey: { status: file.answer_key.status },
    sources: file.sources.map((source) => ({ kind: source.kind, url: source.url ?? null })),
    stimuli: file.stimuli.map((item) => ({
      id: item.id,
      title: item.title ?? null,
      text: item.text,
    })),
    questions: file.questions.map((question) => ({
      id: question.id,
      number: question.number,
      section: question.section,
      stimulusId: question.stimulus_id ?? null,
      command: question.command ?? null,
      statement: question.statement,
      options: question.options ?? null,
      answer: question.answer,
      status: question.status,
      hasFigure: question.has_figure ?? false,
      topics: question.topics.map((topic) => ({
        topicId: topic.topic_id,
        subtopic: topic.subtopic,
        confidence: topic.confidence,
      })),
      needsManualCheck: question.needs_manual_check,
      outdated: question.outdated && {
        reason: question.outdated.reason,
        replacedBy: question.outdated.replaced_by,
        markedOn: question.outdated.marked_on,
      },
    })),
  };
}

export type ExamPaperParse =
  { ok: true; file: ExamPaperFile } | { ok: false; messages: ReadonlyArray<string> };

/** Messages carry the path of the field and never the value, which may be exam text. */
export function parseExamPaperFile(raw: string): ExamPaperParse {
  let root: unknown;
  try {
    root = JSON.parse(raw);
  } catch {
    return { ok: false, messages: ['O arquivo não é um JSON válido.'] };
  }
  const parsed = examPaperFileSchema.safeParse(root);
  if (!parsed.success) {
    const messages = parsed.error.issues.map((issue) =>
      issue.code === 'unrecognized_keys'
        ? `${formatPath(issue.path) || 'raiz'}: campo não esperado (${issue.keys.join(', ')})`
        : `${formatPath(issue.path) || 'raiz'}: valor ausente ou inválido`,
    );
    return { ok: false, messages };
  }
  return { ok: true, file: toDomain(parsed.data) };
}
