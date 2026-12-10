import { randomUUID } from 'node:crypto';
import { analyzeImportRequest } from '../../src/modules/questions/actions/import-analysis.ts';
import { importQuestionBatch } from '../../src/modules/questions/data/import-batch.ts';
import {
  calendarDayStart,
  canonicalQuestionContent,
  formatContentHash,
  type BatchQuestion,
} from '../../src/modules/questions/domain/index.ts';
import { sha256Hex } from '../../src/shared/utils/sha256.ts';
import type { DbClient } from '../../src/shared/supabase/types.ts';
import { l1Json, L1_EXPECTED_COUNT } from './question-batches.ts';

// Fictitious content only (SPEC-006 § 4, ADR-019). Every statement starts with one of these
// prefixes so the purge below never touches anything else in the local database.
const FICTITIOUS_STATEMENT_PREFIXES = [
  'Enunciado fictício',
  'Item fictício',
  'Fictitious',
  'Integration question',
] as const;
export const FICTITIOUS_AGENCY = 'TRT-99';
export const L1_POSITION = 'Analista Judiciário - Tecnologia da Informação';

/** Removes the fictitious papers and questions (answers and question_topics go by cascade). */
export async function purgeFictitiousBank(admin: DbClient): Promise<void> {
  for (const prefix of FICTITIOUS_STATEMENT_PREFIXES) {
    const { error } = await admin.from('questions').delete().like('statement', `${prefix}%`);
    if (error) throw error;
  }
  const papers = await admin.from('papers').delete().eq('agency', FICTITIOUS_AGENCY);
  if (papers.error) throw papers.error;
}

/** Rows without a foreign key to the user: removed by hand before the user is deleted. */
export async function deleteUserBankData(admin: DbClient, userId: string): Promise<void> {
  for (const table of ['answers', 'external_results', 'ai_requests'] as const) {
    const { error } = await admin.from(table).delete().eq('user_id', userId);
    if (error) throw error;
  }
}

export async function setAIMode(
  admin: DbClient,
  userId: string,
  mode: 'off' | 'manual' | 'api',
): Promise<void> {
  const { error } = await admin.from('settings').upsert({ user_id: userId, ai_mode: mode });
  if (error) throw error;
}

export async function hashOf(question: BatchQuestion, examBoardId: string): Promise<string> {
  return formatContentHash(
    await sha256Hex(
      canonicalQuestionContent({
        examBoardId,
        format: question.format,
        baseText: question.baseText,
        statement: question.statement,
        options: question.options,
      }),
    ),
  );
}

/** A question already in the bank (another paper or none), to collide with an import. */
export async function insertExistingQuestion(
  admin: DbClient,
  contentHash: string,
  examBoardId = 'fcc',
): Promise<string> {
  const { data, error } = await admin
    .from('questions')
    .insert({
      exam_board_id: examBoardId,
      format: 'true_false',
      statement: `Fictitious existing question ${randomUUID()}`,
      answer_key: 'C',
      source: 'user',
      content_hash: contentHash,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export function toRaw(json: unknown): string {
  return JSON.stringify(json);
}

export type GeneratedJsonOptions = {
  topicId: string;
  subtopic?: string | null;
  quantity: number;
  format?: 'true_false' | 'multiple_choice';
  tag?: string;
};

/** The pasted JSON of generated questions; each statement is unique per tag. */
export function generatedJson(options: GeneratedJsonOptions): Record<string, unknown> {
  const tag = options.tag ?? randomUUID();
  const format = options.format ?? 'true_false';
  return {
    schema_version: 1,
    questions: Array.from({ length: options.quantity }, (_, index) => ({
      format,
      base_text: null,
      statement: `Item fictício ${tag} número ${index + 1} sobre um tema imaginário.`,
      options:
        format === 'true_false'
          ? null
          : (['A', 'B', 'C', 'D'] as const).map((letter) => ({
              letter,
              text: `Alternativa fictícia ${letter}`,
            })),
      answer_key: format === 'true_false' ? 'E' : 'B',
      topics: [{ topic_id: options.topicId, subtopic: options.subtopic ?? null }],
      commentary_md: `Comentário fictício ${index + 1}.`,
    })),
  };
}

export async function insertOpenRequest(
  client: DbClient,
  input: {
    type: 'paper_extraction' | 'questions';
    rawResponse: string | null;
    reference: Record<string, string | number | null>;
  },
): Promise<string> {
  const { data, error } = await client
    .from('ai_requests')
    .insert({
      type: input.type,
      mode: 'manual',
      prompt: 'Prompt fictício',
      raw_response: input.rawResponse,
      reference: input.reference,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/**
 * Imports a pasted paper straight through the data layer, with the same mapping the action uses:
 * the quickest way to arrange a bank for tests of practice, coverage and export.
 */
export async function importPaperAs(
  client: DbClient,
  json: ReturnType<typeof l1Json>,
  expectedCount = L1_EXPECTED_COUNT,
): Promise<{ paperId: string; requestId: string }> {
  const requestId = await insertOpenRequest(client, {
    type: 'paper_extraction',
    rawResponse: toRaw(json),
    reference: { expected_count: expectedCount },
  });
  const request = await client.from('ai_requests').select('*').eq('id', requestId).single();
  if (request.error) throw request.error;
  const analysis = await analyzeImportRequest(
    client,
    {
      id: request.data.id,
      type: 'paper_extraction',
      mode: 'manual',
      status: 'awaiting_response',
      prompt: request.data.prompt,
      rawResponse: request.data.raw_response,
      reference: { expected_count: expectedCount },
      createdAt: new Date(request.data.created_at),
      importedAt: null,
    },
    new Date(),
  );
  if (!analysis.ok || analysis.value.stage !== 'analyzed' || analysis.value.paper === null) {
    throw new Error(`Arrange failed: ${JSON.stringify(analysis)}`);
  }
  const { paper, newQuestions } = analysis.value;
  const imported = await importQuestionBatch(client, {
    aiRequestId: requestId,
    paper,
    questions: newQuestions.map((question) => ({
      ...question,
      examBoardId: paper.examBoardId,
      source: 'past_paper',
      commentarySource: question.commentaryMd === null ? null : 'ai_manual',
      outdatedAt: question.outdated ? calendarDayStart(question.outdated.markedOn) : null,
    })),
  });
  if (!imported.ok || imported.paperId === null) throw new Error('Arrange failed: import');
  return { paperId: imported.paperId, requestId };
}

export async function questionIdOfNumber(
  admin: DbClient,
  paperId: string,
  number: number,
): Promise<string> {
  const { data, error } = await admin
    .from('questions')
    .select('id')
    .eq('paper_id', paperId)
    .eq('number', number)
    .single();
  if (error) throw error;
  return data.id;
}
