import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AIRequest } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import {
  deleteUserBankData,
  importPaperAs,
  purgeFictitiousBank,
  toRaw,
} from '#factories/question-bank';
import { l1Json, L1_EXPECTED_COUNT } from '#factories/question-batches';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { analyzeImportRequest } from './import-analysis';

const admin = createAdminClient();
let user: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
});

beforeEach(async () => {
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, user.id);
});

afterEach(async () => {
  await purgeFictitiousBank(admin);
});

afterAll(async () => {
  await deleteUserBankData(admin, user.id);
  await deleteUser(admin, user.id);
});

function request(rawResponse: string | null): AIRequest {
  return {
    id: '8a3c0e1e-0000-4000-8000-000000000001',
    type: 'paper_extraction',
    mode: 'manual',
    status: 'awaiting_response',
    prompt: 'p',
    rawResponse,
    reference: { expected_count: L1_EXPECTED_COUNT },
    createdAt: new Date(),
    importedAt: null,
  };
}

async function analyze(rawResponse: string | null) {
  const result = await analyzeImportRequest(client, request(rawResponse), new Date());
  if (!result.ok) throw new Error('analysis failed to load');
  return result.value;
}

describe('analyzeImportRequest against the database', () => {
  it('waits for a response and rejects one that is not JSON (CA-1)', async () => {
    expect(await analyze(null)).toEqual({ stage: 'awaiting_response' });
    expect(await analyze('{')).toMatchObject({
      stage: 'invalid',
      issues: [{ kind: 'invalid_json' }],
    });
  });

  it('points out the stored paper and the questions already in the bank (CA-16, CA-17)', async () => {
    const before = await analyze(toRaw(l1Json()));
    expect(before).toMatchObject({ stage: 'analyzed', existingPaper: null, alreadyInBank: [] });

    await importPaperAs(client, l1Json());
    const after = await analyze(toRaw(l1Json()));

    expect(after.stage).toBe('analyzed');
    if (after.stage !== 'analyzed') return;
    expect(after.existingPaper).not.toBeNull();
    expect(after.newQuestions).toEqual([]);
    expect(after.alreadyInBank).toHaveLength(9);
  });

  it('picks the same check sample every time for a request (CA-18)', async () => {
    const first = await analyze(toRaw(l1Json()));
    const second = await analyze(toRaw(l1Json()));

    expect(first).toEqual(second);
  });
});
