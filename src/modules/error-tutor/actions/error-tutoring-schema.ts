import { z } from 'zod';
import { MAX_RAW_RESPONSE_BYTES } from '@/modules/questions';
import { MAX_TUTORING_QUESTIONS, type ErrorTutoring, type TutoringIssue } from '../domain';

export const MAX_TUTORING_SOURCES = 5;
export const MAX_CARDS_PER_ITEM = 3;

const text = (max: number) => z.string().trim().min(1).max(max);

const source = z.strictObject({
  citation: text(200),
  certainty: z.enum(['confirmed', 'uncertain']),
});
const conceptCard = z.strictObject({
  topic_id: text(60),
  subtopic: text(200),
  front: text(200),
  back: text(400),
  citation: text(200).nullable(),
});

export const errorTutoringSchema = z.strictObject({
  schema_version: z.literal(1),
  items: z
    .array(
      z.strictObject({
        question_id: z.uuid(),
        why_correct: text(3_000),
        options: z
          .array(
            z.strictObject({
              letter: z.enum(['A', 'B', 'C', 'D', 'E']),
              verdict: z.enum(['correct', 'wrong']),
              why: text(1_500),
            }),
          )
          .nullable(),
        true_false: z
          .strictObject({ key: z.enum(['C', 'E']), exact_point: text(1_500) })
          .nullable(),
        sources: z.array(source).max(MAX_TUTORING_SOURCES),
        source_unknown: z.boolean(),
        outdated_suggestion: z
          .strictObject({ reason: text(500), replaced_by: text(200) })
          .nullable(),
        cards: z.array(conceptCard).max(MAX_CARDS_PER_ITEM),
      }),
    )
    .min(1)
    .max(MAX_TUTORING_QUESTIONS),
});

export type TutoringParse =
  { ok: true; value: ErrorTutoring } | { ok: false; issues: ReadonlyArray<TutoringIssue> };

type Path = ReadonlyArray<PropertyKey>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasValueAt(root: unknown, path: Path): boolean {
  let current: unknown = root;
  for (const key of path) {
    if (Array.isArray(current) && typeof key === 'number' && key < current.length) {
      current = current[key];
    } else if (isRecord(current) && typeof key === 'string' && Object.hasOwn(current, key)) {
      current = current[key];
    } else {
      return false;
    }
  }
  return true;
}

function fieldPath(path: Path): string {
  return path
    .map((key, position) =>
      typeof key === 'number' ? `[${key}]` : `${position === 0 ? '' : '.'}${String(key)}`,
    )
    .join('');
}

function describe(path: Path, problem: string): string {
  const [head, index] = path;
  if (head === 'items' && typeof index === 'number') return `Item ${index + 1}: ${problem}`;
  return problem.charAt(0).toUpperCase() + problem.slice(1);
}

function itemPath(path: Path): Path {
  return path[0] === 'items' && typeof path[1] === 'number' ? path.slice(2) : path;
}

function toTutoringIssues(root: unknown, error: z.ZodError): TutoringIssue[] {
  return error.issues.flatMap((issue): TutoringIssue[] => {
    const { path } = issue;
    if (path.length === 1 && path[0] === 'items' && issue.code !== 'invalid_type') {
      return [
        {
          order: null,
          message: `O JSON precisa ter de 1 a ${MAX_TUTORING_QUESTIONS} itens, um por questão do pacote.`,
        },
      ];
    }
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        order: null,
        message: describe(path, `campo não esperado \`${fieldPath([...itemPath(path), key])}\`.`),
      }));
    }
    const field = fieldPath(itemPath(path));
    const problem = hasValueAt(root, path)
      ? `valor inválido em \`${field}\`.`
      : `falta o campo \`${field}\`.`;
    return [{ order: null, message: describe(path, problem) }];
  });
}

/** A single fenced block, with or without the json tag, and nothing else but spaces around it. */
const FENCED_JSON = /^\s*```(?:json)?[ \t]*\r?\n((?:(?!```)[\s\S])*?)\r?\n?```\s*$/;

function unfence(raw: string): string {
  return FENCED_JSON.exec(raw)?.[1] ?? raw;
}

function jsonErrorPosition(error: unknown): number | null {
  const match = error instanceof Error ? /position (\d+)/.exec(error.message) : null;
  return match ? Number(match[1]) : null;
}

/** Size, JSON.parse (also inside a ```json block) and the strict schema of a pasted tutoring (CA-1, CA-5). */
export function parseErrorTutoring(raw: string): TutoringParse {
  if (raw.trim() === '') {
    return { ok: false, issues: [{ order: null, message: 'Cole a resposta do Claude.' }] };
  }
  if (new TextEncoder().encode(raw).length > MAX_RAW_RESPONSE_BYTES) {
    return {
      ok: false,
      issues: [
        {
          order: null,
          message: `A resposta colada passa de ${MAX_RAW_RESPONSE_BYTES / 1_000_000} MB; escolha menos questões e tente de novo.`,
        },
      ],
    };
  }
  let root: unknown;
  try {
    root = JSON.parse(unfence(raw));
  } catch (error) {
    const position = jsonErrorPosition(error);
    return {
      ok: false,
      issues: [
        {
          order: null,
          message:
            position === null
              ? 'A resposta colada não é um JSON válido.'
              : `A resposta colada não é um JSON válido (erro na posição ${position}).`,
        },
      ],
    };
  }
  const parsed = errorTutoringSchema.safeParse(root);
  if (!parsed.success) return { ok: false, issues: toTutoringIssues(root, parsed.error) };
  return { ok: true, value: parsed.data };
}
