import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { deleteUserBankData, setAIMode } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteSettings,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import {
  discardAIRequest,
  insertAIRequest,
  listImportedAIRequests,
  listOpenAIRequests,
  readAIMode,
  readAIRequest,
  saveManualResponse,
} from './ai-requests-repository';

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
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteUser(admin, user.id);
  }
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteSettings(admin, user.id);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function openRequest(client = clientA): Promise<string> {
  const inserted = await insertAIRequest(client, {
    type: 'paper_extraction',
    mode: 'manual',
    prompt: 'Prompt fictício',
    reference: { expected_count: null },
  });
  if (!inserted.ok) throw new Error('could not insert');
  return inserted.id;
}

describe('ai requests repository', () => {
  it('saves the pasted response and merges the reference patch, keeping the request open (CA-1)', async () => {
    const requestId = await insertAIRequest(clientA, {
      type: 'paper_extraction',
      mode: 'manual',
      prompt: 'p',
      reference: { kept: 'yes' },
    });
    if (!requestId.ok) throw new Error('insert failed');

    const saved = await saveManualResponse(clientA, requestId.id, 'não é JSON', {
      expected_count: 10,
    });

    expect(saved).toEqual({ ok: true });
    expect(await readAIRequest(clientA, requestId.id)).toMatchObject({
      value: {
        rawResponse: 'não é JSON',
        status: 'awaiting_response',
        reference: { kept: 'yes', expected_count: 10 },
      },
    });
  });

  it('refuses to save into or discard a closed request (CA-21, CA-22)', async () => {
    const requestId = await openRequest();
    expect(await discardAIRequest(clientA, requestId)).toEqual({ ok: true });

    expect(await saveManualResponse(clientA, requestId, 'x')).toEqual({
      ok: false,
      error: 'not_open',
    });
    expect(await discardAIRequest(clientA, requestId)).toEqual({ ok: false, error: 'not_open' });
  });

  it('does not show or change the request of another user (RLS)', async () => {
    const requestId = await openRequest(clientA);

    expect(await readAIRequest(clientB, requestId)).toEqual({ ok: true, value: null });
    expect(await saveManualResponse(clientB, requestId, 'x')).toEqual({
      ok: false,
      error: 'not_open',
    });
    expect(await discardAIRequest(clientB, requestId)).toEqual({ ok: false, error: 'not_open' });
    expect(await listOpenAIRequests(clientB, userB.id, ['paper_extraction'])).toEqual({
      ok: true,
      value: [],
    });
  });

  it('lists the open requests of the asked types, newest first', async () => {
    const first = await openRequest();
    const second = await openRequest();
    const discarded = await openRequest();
    await discardAIRequest(clientA, discarded);

    const listed = await listOpenAIRequests(clientA, userA.id, ['paper_extraction']);

    expect(listed.ok && listed.value.map((request) => request.id)).toEqual([second, first]);
  });

  it('stores the lists of a reference as JSON arrays (SPEC-018 CA-12)', async () => {
    const inserted = await insertAIRequest(clientA, {
      type: 'error_tutoring',
      mode: 'manual',
      prompt: 'Pacote fictício',
      reference: { skill: 'error-tutor', question_ids: ['a', 'b'] },
    });
    if (!inserted.ok) throw new Error('insert failed');

    expect(await readAIRequest(clientA, inserted.id)).toMatchObject({
      value: {
        type: 'error_tutoring',
        reference: { skill: 'error-tutor', question_ids: ['a', 'b'] },
      },
    });
  });

  it('lists the imported requests of one type, latest import first, up to the limit (SPEC-018 CA-10)', async () => {
    const insertImported = async (
      type: 'error_tutoring' | 'paper_extraction',
      importedAt: string,
    ) => {
      const { data, error } = await admin
        .from('ai_requests')
        .insert({
          user_id: userA.id,
          type,
          mode: 'manual',
          prompt: 'p',
          status: 'imported',
          imported_at: importedAt,
          reference: { question_ids: ['q'] },
        })
        .select('id')
        .single();
      if (error) throw error;
      return data.id;
    };
    const older = await insertImported('error_tutoring', '2026-12-01T10:00:00Z');
    const newer = await insertImported('error_tutoring', '2026-12-02T10:00:00Z');
    const newest = await insertImported('error_tutoring', '2026-12-03T10:00:00Z');
    await insertImported('paper_extraction', '2026-12-04T10:00:00Z');
    const open = await insertAIRequest(clientA, {
      type: 'error_tutoring',
      mode: 'manual',
      prompt: 'p',
      reference: {},
    });
    if (!open.ok) throw new Error('insert failed');

    const listed = await listImportedAIRequests(clientA, userA.id, 'error_tutoring', 2);

    expect(listed.ok && listed.value.map((request) => request.id)).toEqual([newest, newer]);
    expect(listed.ok && listed.value[0]).toMatchObject({
      status: 'imported',
      importedAt: new Date('2026-12-03T10:00:00Z'),
      reference: { question_ids: ['q'] },
    });
    const all = await listImportedAIRequests(clientA, userA.id, 'error_tutoring', 20);
    expect(all.ok && all.value.map((request) => request.id)).toEqual([newest, newer, older]);
    expect(await listImportedAIRequests(clientB, userB.id, 'error_tutoring', 20)).toEqual({
      ok: true,
      value: [],
    });
  });

  it('reads the AI mode: manual without a settings row, otherwise the stored one (CA-14)', async () => {
    expect(await readAIMode(clientA, userA.id)).toEqual({ ok: true, value: 'manual' });

    await setAIMode(admin, userA.id, 'off');

    expect(await readAIMode(clientA, userA.id)).toEqual({ ok: true, value: 'off' });
  });
});
