import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  deleteUserBankData,
  importPaperAs,
  purgeFictitiousBank,
  questionIdOfNumber,
} from '#factories/question-bank';
import { l1Json } from '#factories/question-batches';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { getPaperDetail } from './get-paper-detail';
import { markQuestionOutdated } from './mark-outdated';

const context = vi.hoisted(() => ({ store: undefined as CookieStore | undefined }));

const Redirect = vi.hoisted(
  () =>
    class Redirect extends Error {
      constructor(readonly destination: string) {
        super(`NEXT_REDIRECT ${destination}`);
      }
    },
);

vi.mock('next/headers', () => ({ cookies: async () => context.store }));
vi.mock('next/navigation', () => ({
  redirect: (destination: string) => {
    throw new Redirect(destination);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const admin = createAdminClient();
let userA: TestUser;
let storeA: CookieStore;
let clientA: DbClient;
let paperId: string;
let question42: string;

beforeAll(async () => {
  userA = await createUser(admin);
  storeA = createCookieStore();
  await signInIntoStore(storeA, userA);
  clientA = await signInAs(userA);
});

afterAll(async () => {
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  await deleteUser(admin, userA.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(storeA);
  await purgeFictitiousBank(admin);
  ({ paperId } = await importPaperAs(clientA, l1Json()));
  question42 = await questionIdOfNumber(admin, paperId, 42);
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Outcome = { redirect: string } | { state: FormState };

async function run(call: () => Promise<FormState>): Promise<Outcome> {
  try {
    return { state: await call() };
  } catch (error) {
    if (error instanceof Redirect) return { redirect: error.destination };
    throw error;
  }
}

function submit(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return run(() => markQuestionOutdated(INITIAL_FORM_STATE, data));
}

async function outdatedColumns(questionId: string) {
  const { data, error } = await admin
    .from('questions')
    .select('outdated_reason, outdated_replaced_by, outdated_at')
    .eq('id', questionId)
    .single();
  if (error) throw error;
  return data;
}

const MARK = {
  intent: 'mark',
  reason: 'Cobra a versão 2013 da norma fictícia NF-1',
  replacedBy: 'NF-1:2022',
};

describe('CA-68 — mark and unmark a question as outdated', () => {
  it('stores reason, replacing norm and the instant of the mark, and goes back to the paper', async () => {
    const before = Date.now();

    const outcome = await submit({ questionId: question42, ...MARK });

    expect(outcome).toEqual({ redirect: `/questions/papers/${paperId}?marked=${question42}` });
    const columns = await outdatedColumns(question42);
    expect(columns.outdated_reason).toBe(MARK.reason);
    expect(columns.outdated_replaced_by).toBe(MARK.replacedBy);
    expect(new Date(columns.outdated_at!).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(columns.outdated_at!).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    const detail = await getPaperDetail(clientA, paperId, { marked: question42 });
    if (!detail.ok || !detail.value) throw new Error('detail failed');
    expect(detail.value.notice).toBe('Questão 42 marcada como desatualizada');
    expect(detail.value.totals).toEqual({ questions: 9, annulled: 1, outdated: 1 });
  });

  it('unmarking clears the three columns together', async () => {
    await submit({ questionId: question42, ...MARK });

    const outcome = await submit({ questionId: question42, intent: 'unmark' });

    expect(outcome).toEqual({ redirect: `/questions/papers/${paperId}?unmarked=${question42}` });
    expect(await outdatedColumns(question42)).toEqual({
      outdated_reason: null,
      outdated_replaced_by: null,
      outdated_at: null,
    });
  });

  it('requires the reason and the replacing norm, keeps what was typed and writes nothing', async () => {
    const typed = { questionId: question42, intent: 'mark', reason: '', replacedBy: 'NF-1:2022' };

    const outcome = await submit(typed);

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        fieldErrors: { reason: expect.any(String) },
        values: { reason: '', replacedBy: 'NF-1:2022' },
      },
    });
    expect((await outdatedColumns(question42)).outdated_at).toBeNull();
  });

  it('answers "Questão não encontrada." for a question that does not exist', async () => {
    const outcome = await submit({ questionId: crypto.randomUUID(), ...MARK });

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Questão não encontrada.' },
    });
  });

  it('the paper detail lists the questions in order with the marks, and answers 404 for a missing paper', async () => {
    await submit({ questionId: question42, ...MARK });

    const detail = await getPaperDetail(clientA, paperId, { confirm: 'unmark', id: question42 });
    const missing = await getPaperDetail(clientA, crypto.randomUUID());
    const malformed = await getPaperDetail(clientA, 'nao-e-um-uuid');

    if (!detail.ok || !detail.value) throw new Error('detail failed');
    expect(detail.value.questions.map((question) => question.number)).toEqual([
      41, 42, 43, 44, 45, 46, 47, 48, 50,
    ]);
    expect(
      detail.value.questions.find((question) => question.number === 42)?.outdated?.replacedBy,
    ).toBe('NF-1:2022');
    expect(detail.value.questions.find((question) => question.number === 47)?.annulled).toBe(true);
    expect(detail.value.confirmUnmarkQuestionId).toBe(question42);
    expect(missing).toEqual({ ok: true, value: null });
    expect(malformed).toEqual({ ok: true, value: null });
  });
});
