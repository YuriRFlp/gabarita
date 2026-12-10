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
  readReferenceCatalog,
  type LoadResult,
  type ReferenceCatalog,
} from '../data/reference-catalog';
import {
  formatContentHash,
  pickCheckSample,
  sampleSize,
  seededRandom,
  validatePaperBatch,
  type BatchPaper,
  type ImportIssue,
  type ImportWarning,
  type SkippedQuestion,
  type ValidQuestion,
} from '../domain';
import { MAX_PAPER_QUESTIONS, parsePaperExtraction } from './import-payload-schema';

export type HashedQuestion = ValidQuestion & { index: number; contentHash: string };

export type ImportAnalysis =
  | { stage: 'awaiting_response' }
  | { stage: 'invalid'; issues: ReadonlyArray<ImportIssue> }
  | {
      stage: 'analyzed';
      paper: BatchPaper;
      newQuestions: ReadonlyArray<HashedQuestion>;
      alreadyInBank: ReadonlyArray<{ question: HashedQuestion; existing: ExistingQuestion }>;
      skipped: ReadonlyArray<SkippedQuestion>;
      warnings: ReadonlyArray<ImportWarning>;
      /** Set when this paper was already imported (CA-16). */
      existingPaper: StoredPaper | null;
      /** Picked from newQuestions with the request id as the seed (CA-18). */
      sample: ReadonlyArray<HashedQuestion>;
    };

const paperReferenceSchema = z.object({
  expected_count: z.number().int().min(1).max(MAX_PAPER_QUESTIONS),
});

/** Expected count stored with the pasted response; null when not informed yet. */
export function expectedCountOf(request: AIRequest): number | null {
  const parsed = paperReferenceSchema.safeParse(request.reference);
  return parsed.success ? parsed.data.expected_count : null;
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
  request: AIRequest,
  now: Date,
  catalog?: ReferenceCatalog,
): Promise<LoadResult<ImportAnalysis>> {
  if (request.rawResponse === null) return { ok: true, value: { stage: 'awaiting_response' } };

  const reference = catalog
    ? { ok: true as const, value: catalog }
    : await readReferenceCatalog(client);
  if (!reference.ok) return reference;

  const expectedCount = expectedCountOf(request);
  if (expectedCount === null) return { ok: true, value: { stage: 'awaiting_response' } };
  const parsed = parsePaperExtraction(request.rawResponse);
  if (!parsed.ok) return { ok: true, value: { stage: 'invalid', issues: parsed.issues } };
  const { paper, skipped } = parsed.value;
  const validation = validatePaperBatch(parsed.value, expectedCount, reference.value, now);
  if (!validation.ok) return { ok: true, value: { stage: 'invalid', issues: validation.issues } };

  const hashed = await hashQuestions(validation.questions);
  const [existing, existingPaper] = await Promise.all([
    findExistingHashes(
      client,
      hashed.map((question) => question.contentHash),
    ),
    findPaper(client, paper),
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
