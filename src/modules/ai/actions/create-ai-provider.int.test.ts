import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { deleteUserBankData } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { readAIRequest } from '../data/ai-requests-repository';
import { createAIProvider } from './create-ai-provider';

const admin = createAdminClient();
let userA: TestUser;
let clientA: DbClient;

beforeAll(async () => {
  userA = await createUser(admin);
  clientA = await signInAs(userA);
});

afterAll(async () => {
  await deleteUserBankData(admin, userA.id);
  await deleteUser(admin, userA.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await deleteUserBankData(admin, userA.id);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the manual provider', () => {
  it('stores an awaiting_response request and hands the prompt back (CA-13)', async () => {
    const started = await createAIProvider(clientA, 'manual').start({
      type: 'questions',
      prompt: 'Prompt fictício',
      reference: { topic_id: 'ia_ml', quantity: 5 },
    });

    if (!started.ok) throw new Error('could not start');
    expect(started).toMatchObject({ delivery: 'manual', prompt: 'Prompt fictício' });
    const stored = await readAIRequest(clientA, started.requestId);
    expect(stored).toMatchObject({
      ok: true,
      value: {
        type: 'questions',
        mode: 'manual',
        status: 'awaiting_response',
        prompt: 'Prompt fictício',
        rawResponse: null,
        reference: { topic_id: 'ia_ml', quantity: 5 },
      },
    });
  });

  it('refuses with off and api, and writes nothing (CA-14)', async () => {
    const input = { type: 'questions', prompt: 'p', reference: {} } as const;

    expect(await createAIProvider(clientA, 'off').start(input)).toEqual({
      ok: false,
      error: 'ai_off',
    });
    expect(await createAIProvider(clientA, 'api').start(input)).toEqual({
      ok: false,
      error: 'api_not_available',
    });
    const { count } = await admin
      .from('ai_requests')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userA.id);
    expect(count).toBe(0);
  });
});
