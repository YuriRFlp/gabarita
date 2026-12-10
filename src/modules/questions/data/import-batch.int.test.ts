import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import {
  FICTITIOUS_AGENCY,
  deleteUserBankData,
  hashOf,
  insertExistingQuestion,
  insertOpenRequest,
  purgeFictitiousBank,
} from '#factories/question-bank';
import { l1Batch } from '#factories/question-batches';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import type { BatchQuestion } from '../domain';
import { importQuestionBatch, type ImportBatchQuestion } from './import-batch';

const admin = createAdminClient();
let userA: TestUser;
let userB: TestUser;
let clientA: DbClient;
let clientB: DbClient;

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  clientA = await signInAs(userA);
  clientB = await signInAs(userB);
});

afterAll(async () => {
  await purgeFictitiousBank(admin);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteUser(admin, user.id);
  }
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  await deleteUserBankData(admin, userB.id);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function toImportQuestion(question: BatchQuestion): Promise<ImportBatchQuestion> {
  return {
    ...question,
    topics: question.topics.map((topic) => ({ topicId: topic.topicId, subtopicId: null })),
    canonicalContent: '',
    contentHash: await hashOf(question, 'fcc'),
    source: 'past_paper',
    examBoardId: 'fcc',
    commentarySource: question.commentaryMd === null ? null : 'ai_manual',
    outdatedAt: null,
  };
}

async function openRequest(client = clientA): Promise<string> {
  return insertOpenRequest(client, { type: 'paper_extraction', rawResponse: null, reference: {} });
}

async function counts() {
  const papers = await admin
    .from('papers')
    .select('id', { count: 'exact', head: true })
    .eq('agency', FICTITIOUS_AGENCY);
  const questions = await admin
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .like('statement', 'Enunciado fictício%');
  return { papers: papers.count ?? 0, questions: questions.count ?? 0 };
}

async function statusOf(requestId: string): Promise<string> {
  const { data, error } = await admin
    .from('ai_requests')
    .select('status')
    .eq('id', requestId)
    .single();
  if (error) throw error;
  return data.status;
}

async function batchInput(aiRequestId: string) {
  const batch = l1Batch();
  return {
    aiRequestId,
    paper: batch.paper,
    questions: await Promise.all(batch.questions.map(toImportQuestion)),
  };
}

describe('importQuestionBatch', () => {
  it('writes the paper and every question in one call and closes the request (CA-19)', async () => {
    const requestId = await openRequest();

    const result = await importQuestionBatch(clientA, await batchInput(requestId));

    expect(result).toMatchObject({ ok: true, importedCount: 9 });
    expect(await counts()).toEqual({ papers: 1, questions: 9 });
    expect(await statusOf(requestId)).toBe('imported');
  });

  it('writes generated questions without a paper (CA-25)', async () => {
    const requestId = await openRequest();
    const { questions } = await batchInput(requestId);

    const result = await importQuestionBatch(clientA, {
      aiRequestId: requestId,
      paper: null,
      questions: questions
        .slice(0, 2)
        .map((question) => ({ ...question, source: 'ai_manual' as const })),
    });

    expect(result).toEqual({ ok: true, paperId: null, importedCount: 2 });
  });

  it('writes nothing when the last question collides with a stored hash (CA-20)', async () => {
    const requestId = await openRequest();
    const input = await batchInput(requestId);
    const last = input.questions.at(-1)!;
    await insertExistingQuestion(admin, last.contentHash);

    const result = await importQuestionBatch(clientA, input);

    expect(result).toEqual({ ok: false, error: 'duplicate_content' });
    expect(await counts()).toEqual({ papers: 0, questions: 0 });
    expect(await statusOf(requestId)).toBe('awaiting_response');
  });

  it('answers paper_exists for a paper already stored and writes nothing else', async () => {
    const first = await importQuestionBatch(clientA, await batchInput(await openRequest()));
    expect(first.ok).toBe(true);
    const requestId = await openRequest();
    const input = await batchInput(requestId);

    const second = await importQuestionBatch(clientA, {
      ...input,
      questions: input.questions
        .slice(0, 1)
        .map((question) => ({ ...question, contentHash: `v1:${'b'.repeat(64)}` })),
    });

    expect(second).toEqual({ ok: false, error: 'paper_exists' });
    expect(await counts()).toEqual({ papers: 1, questions: 9 });
    expect(await statusOf(requestId)).toBe('awaiting_response');
  });

  it('answers request_not_open for a request already imported (CA-21)', async () => {
    const requestId = await openRequest();
    await importQuestionBatch(clientA, await batchInput(requestId));
    const input = await batchInput(requestId);

    const again = await importQuestionBatch(clientA, {
      ...input,
      paper: null,
      questions: input.questions
        .map((question) => ({ ...question, contentHash: `v1:${'c'.repeat(64)}` }))
        .slice(0, 1),
    });

    expect(again).toEqual({ ok: false, error: 'request_not_open' });
    expect(await counts()).toEqual({ papers: 1, questions: 9 });
  });

  it('answers request_not_open for a request of another user (RLS)', async () => {
    const requestId = await openRequest(clientB);

    const result = await importQuestionBatch(clientA, await batchInput(requestId));

    expect(result).toEqual({ ok: false, error: 'request_not_open' });
    expect(await counts()).toEqual({ papers: 0, questions: 0 });
    expect(await statusOf(requestId)).toBe('awaiting_response');
  });
});
