import { z } from 'zod';
import type { AIRequest } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { sha256Hex } from '@/shared/utils/sha256';
import {
  findExistingHashes,
  findPaper,
  type ExistingQuestion,
  type StoredPaper,
} from '../data/questions-repository';
import {
  LOAD_FAILED,
  readReferenceCatalog,
  type LoadResult,
  type ReferenceCatalog,
} from '../data/reference-catalog';
import {
  QUESTION_FORMATS,
  formatContentHash,
  pickCheckSample,
  sampleSize,
  seededRandom,
  validateGeneratedBatch,
  validatePaperBatch,
  type BatchPaper,
  type GeneratedRequest,
  type ImportIssue,
  type ImportWarning,
  type SkippedQuestion,
  type ValidQuestion,
} from '../domain';
import {
  MAX_PAPER_QUESTIONS,
  parseGeneratedQuestions,
  parsePaperExtraction,
} from './import-payload-schema';

export type ImportRequestType = 'paper_extraction' | 'questions';

export type HashedQuestion = ValidQuestion & { index: number; contentHash: string };

export type ImportAnalysis =
  | { stage: 'awaiting_response' }
  | { stage: 'invalid'; issues: ReadonlyArray<ImportIssue> }
  | {
      stage: 'analyzed';
      paper: BatchPaper | null;
      newQuestions: ReadonlyArray<HashedQuestion>;
      alreadyInBank: ReadonlyArray<{ question: HashedQuestion; existing: ExistingQuestion }>;
      skipped: ReadonlyArray<SkippedQuestion>;
      warnings: ReadonlyArray<ImportWarning>;
      /** Set when this paper was already imported (CA-16). */
      existingPaper: StoredPaper | null;
      /** Picked from newQuestions with the request id as the seed (CA-18). */
      sample: ReadonlyArray<HashedQuestion>;
    };

export function isImportRequestType(type: string): type is ImportRequestType {
  return type === 'paper_extraction' || type === 'questions';
}

const paperReferenceSchema = z.object({
  expected_count: z.number().int().min(1).max(MAX_PAPER_QUESTIONS),
});

const generatedReferenceSchema = z.object({
  topic_id: z.string(),
  subtopic_id: z.string().nullable(),
  exam_board_id: z.string(),
  format: z.enum(QUESTION_FORMATS),
  quantity: z.number().int(),
});

/** Expected count stored with the pasted response; null when not informed yet. */
export function expectedCountOf(request: AIRequest): number | null {
  const parsed = paperReferenceSchema.safeParse(request.reference);
  return parsed.success ? parsed.data.expected_count : null;
}

/** The generation request stored in ai_requests.reference (CA-23); null when malformed. */
export function generatedRequestOf(request: AIRequest): GeneratedRequest | null {
  const parsed = generatedReferenceSchema.safeParse(request.reference);
  if (!parsed.success) return null;
  return {
    topicId: parsed.data.topic_id,
    subtopicId: parsed.data.subtopic_id,
    examBoardId: parsed.data.exam_board_id,
    format: parsed.data.format,
    quantity: parsed.data.quantity,
  };
}

async function hashQuestions(questions: ReadonlyArray<ValidQuestion>): Promise<HashedQuestion[]> {
  return Promise.all(
    questions.map(async (question, index) => ({
      ...question,
      index,
      contentHash: formatContentHash(await sha256Hex(question.canonicalContent)),
    })),
  );
}

/**
 * Re-reads everything from the stored raw_response (never from the browser, CA-21): shape, domain
 * coherence, hashes against the bank, the paper's natural key and the check sample.
 */
export async function analyzeImportRequest(
  client: DbClient,
  request: AIRequest & { type: ImportRequestType },
  now: Date,
  catalog?: ReferenceCatalog,
): Promise<LoadResult<ImportAnalysis>> {
  if (request.rawResponse === null) return { ok: true, value: { stage: 'awaiting_response' } };

  const reference = catalog
    ? { ok: true as const, value: catalog }
    : await readReferenceCatalog(client);
  if (!reference.ok) return reference;

  let paper: BatchPaper | null = null;
  let skipped: ReadonlyArray<SkippedQuestion> = [];
  let validation;
  if (request.type === 'paper_extraction') {
    const expectedCount = expectedCountOf(request);
    if (expectedCount === null) return { ok: true, value: { stage: 'awaiting_response' } };
    const parsed = parsePaperExtraction(request.rawResponse);
    if (!parsed.ok) return { ok: true, value: { stage: 'invalid', issues: parsed.issues } };
    paper = parsed.value.paper;
    skipped = parsed.value.skipped;
    validation = validatePaperBatch(parsed.value, expectedCount, reference.value, now);
  } else {
    const generated = generatedRequestOf(request);
    if (generated === null) {
      console.error('analyzeImportRequest: malformed generation reference', request.id);
      return LOAD_FAILED;
    }
    const parsed = parseGeneratedQuestions(request.rawResponse);
    if (!parsed.ok) return { ok: true, value: { stage: 'invalid', issues: parsed.issues } };
    validation = validateGeneratedBatch(parsed.value, generated, reference.value);
  }
  if (!validation.ok) return { ok: true, value: { stage: 'invalid', issues: validation.issues } };

  const hashed = await hashQuestions(validation.questions);
  const [existing, existingPaper] = await Promise.all([
    findExistingHashes(
      client,
      hashed.map((question) => question.contentHash),
    ),
    paper ? findPaper(client, paper) : Promise.resolve({ ok: true as const, value: null }),
  ]);
  if (!existing.ok) return existing;
  if (!existingPaper.ok) return existingPaper;

  const newQuestions: HashedQuestion[] = [];
  const alreadyInBank: Array<{ question: HashedQuestion; existing: ExistingQuestion }> = [];
  for (const question of hashed) {
    const found = existing.value.get(question.contentHash);
    if (found) alreadyInBank.push({ question, existing: found });
    else newQuestions.push(question);
  }

  return {
    ok: true,
    value: {
      stage: 'analyzed',
      paper,
      newQuestions,
      alreadyInBank,
      skipped,
      warnings: validation.warnings,
      existingPaper: existingPaper.value,
      sample: pickCheckSample(
        newQuestions,
        sampleSize(newQuestions.length),
        seededRandom(request.id),
      ),
    },
  };
}
