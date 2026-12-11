import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTopicMap, type TopicMap } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import { deleteUserBankData } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { addDays, calendarDate } from '../domain';
import { deleteExternalResult } from './delete-external-result';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { getExternalResults } from './get-external-results';
import { recordExternalResult } from './record-external-result';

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
const questions: string[] = [];
let userA: TestUser;
let userB: TestUser;
let storeA: CookieStore;
let clientA: DbClient;
let clientB: DbClient;

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  storeA = createCookieStore();
  await signInIntoStore(storeA, userA);
  clientA = await signInAs(userA);
  clientB = await signInAs(userB);
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteUser(admin, user.id);
  }
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(storeA);
  for (const user of [userA, userB]) await deleteUserBankData(admin, user.id);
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

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const today = () => calendarDate(new Date());

/** Lançamento E1 (SPEC-006 § 4.8). */
function e1(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    topicId: 'banco_dados',
    examBoardId: 'fcc',
    platform: 'Plataforma X',
    questionCount: '20',
    correctCount: '15',
    guessedCorrectCount: '3',
    answeredOn: today(),
    ...overrides,
  };
}

function record(fields: Record<string, string>) {
  return run(() => recordExternalResult(INITIAL_FORM_STATE, form(fields)));
}

async function resultRows(userId: string) {
  const { data, error } = await admin
    .from('external_results')
    .select('*')
    .eq('user_id', userId)
    .order('created_at');
  if (error) throw error;
  return data;
}

async function performance(client: DbClient, userId: string, topicId: string) {
  const { data, error } = await client
    .from('v_topic_performance')
    .select('answered, firm_correct, mastery_rate')
    .eq('user_id', userId)
    .eq('topic_id', topicId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function view(searchParams: Record<string, string> = {}, client = clientA, user = userA) {
  const result = await getExternalResults(client, user.id, searchParams, new Date());
  if (!result.ok) throw new Error('getExternalResults failed');
  return result.value;
}

function mapEntry(map: TopicMap, topicId: string) {
  return map.entries.find((entry) => entry.topic.id === topicId);
}

async function insertResult(userId: string, overrides: Record<string, unknown> = {}) {
  const { data, error } = await admin
    .from('external_results')
    .insert({
      user_id: userId,
      topic_id: 'banco_dados',
      question_count: 20,
      correct_count: 15,
      guessed_correct_count: 3,
      answered_on: today(),
      ...overrides,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

describe('CA-55 — record an external result', () => {
  it('stores E1 for the user and goes back with the confirmation', async () => {
    const outcome = await record(e1());

    const [row] = await resultRows(userA.id);
    expect(outcome).toEqual({ redirect: `/questions/external?recorded=${row!.id}` });
    expect(row).toMatchObject({
      user_id: userA.id,
      topic_id: 'banco_dados',
      exam_board_id: 'fcc',
      platform: 'Plataforma X',
      question_count: 20,
      correct_count: 15,
      guessed_correct_count: 3,
      answered_on: today(),
    });
    const page = await view({ recorded: row!.id });
    expect(page.notice).toBe('Resultado registrado: 20 questões de Banco de dados e SQL');
  });

  it('turns empty optional fields into null and the empty guessed count into 0', async () => {
    await record(e1({ examBoardId: '', platform: '  ', guessedCorrectCount: '' }));

    expect(await resultRows(userA.id)).toMatchObject([
      { exam_board_id: null, platform: null, guessed_correct_count: 0 },
    ]);
  });

  it('writes nothing and gives the typed values back when the form is invalid', async () => {
    const typed = e1({ correctCount: '25' });

    const outcome = await record(typed);

    expect(outcome).toEqual({
      state: {
        status: 'error',
        message: 'Corrija os campos destacados.',
        fieldErrors: { correctCount: 'Os acertos não podem passar da quantidade.' },
        values: typed,
      },
    });
    expect(await resultRows(userA.id)).toEqual([]);
  });

  it('refuses a future date in Brasília and a general topic', async () => {
    const future = await record(e1({ answeredOn: addDays(today(), 2) }));
    const general = await record(e1({ topicId: 'portugues' }));

    expect(future).toMatchObject({
      state: { status: 'error', fieldErrors: { answeredOn: expect.any(String) } },
    });
    expect(general).toMatchObject({
      state: {
        status: 'error',
        fieldErrors: { topicId: 'Assuntos gerais ficam para uma versão futura.' },
      },
    });
    expect(await resultRows(userA.id)).toEqual([]);
  });
});

describe('CA-56 — an external result feeds the domain of the topic', () => {
  it('adds 20 answers and 12 firm hits to 10 answers with 6 firm hits (30, 18, 0.600) and updates the map', async () => {
    const question = await createQuestion(admin, ['banco_dados']);
    questions.push(question);
    await createAnswers(admin, userA.id, question, [
      ...Array.from({ length: 6 }, () => ({
        correct: true as const,
        confidence: 'certain' as const,
      })),
      ...Array.from({ length: 4 }, () => ({
        correct: false as const,
        confidence: 'certain' as const,
      })),
    ]);
    expect(await performance(clientA, userA.id, 'banco_dados')).toMatchObject({
      answered: 10,
      firm_correct: 6,
    });

    await record(e1());

    const row = await performance(clientA, userA.id, 'banco_dados');
    expect(row).toMatchObject({ answered: 30, firm_correct: 18 });
    expect(Number(row?.mastery_rate)).toBeCloseTo(0.6, 3);
    const map = await getTopicMap(clientA, userA.id, {
      view: 'list',
      category: 'all',
      profile: 'all',
      sort: 'urgency',
    });
    if (!map.ok) throw new Error('map failed');
    expect(mapEntry(map.value, 'banco_dados')?.mastery).toMatchObject({
      kind: 'measured',
      answered: 30,
      firmCorrect: 18,
    });
  });

  it('counts a result dated today − 60 days and ignores one dated today − 61', async () => {
    await insertResult(userA.id, {
      answered_on: addDays(today(), -60),
      question_count: 7,
      correct_count: 7,
      guessed_correct_count: 0,
    });
    await insertResult(userA.id, {
      answered_on: addDays(today(), -61),
      question_count: 100,
      correct_count: 100,
      guessed_correct_count: 0,
    });

    const row = await performance(clientA, userA.id, 'banco_dados');

    expect(row).toMatchObject({ answered: 7, firm_correct: 7 });
  });

  it('gives a topic with only an external result a domain, for that user only', async () => {
    await record(
      e1({ topicId: 'redes', questionCount: '10', correctCount: '8', guessedCorrectCount: '0' }),
    );

    expect(await performance(clientA, userA.id, 'redes')).toMatchObject({
      answered: 10,
      firm_correct: 8,
    });
    expect(await performance(clientB, userB.id, 'redes')).toBeNull();
  });
});

describe('CA-59 — the external results page', () => {
  it('lists the results newest first with their firm hits, board, platform and the volume', async () => {
    await insertResult(userA.id, {
      answered_on: addDays(today(), -3),
      platform: null,
      topic_id: 'redes',
      exam_board_id: null,
    });
    await record(e1());

    const page = await view();

    expect(page.results.map((entry) => entry.answeredOn)).toEqual([today(), addDays(today(), -3)]);
    expect(page.results[0]).toMatchObject({
      topicName: 'Banco de dados e SQL',
      examBoardName: 'Fundação Carlos Chagas',
      platform: 'Plataforma X',
      questionCount: 20,
      correctCount: 15,
      firmCorrect: 12,
    });
    expect(page.results[1]).toMatchObject({ examBoardName: null, platform: null });
    expect(page.volume.last7Days.external).toBe(40);
    expect(page.volume.last30Days.total).toBeGreaterThanOrEqual(40);
    expect(page.platforms).toEqual(['Plataforma X']);
    expect(page.defaults.answeredOn).toBe(today());
  });

  it('offers only technical topics and prefills ?topic= when it is one of them', async () => {
    const technical = await admin.from('topics').select('id').eq('category', 'specific');

    const prefilled = await view({ topic: 'redes' });
    const general = await view({ topic: 'portugues' });

    expect(prefilled.topics).toHaveLength(technical.data!.length);
    expect(prefilled.topics.map((topic) => topic.id)).not.toContain('portugues');
    expect(prefilled.defaults.topicId).toBe('redes');
    expect(general.defaults.topicId).toBeNull();
  });

  it('shows only the 50 most recent results', async () => {
    const rows = Array.from({ length: 55 }, (_, index) => ({
      user_id: userA.id,
      topic_id: 'banco_dados',
      question_count: 10,
      correct_count: 5,
      answered_on: addDays(today(), -index),
    }));
    const inserted = await admin.from('external_results').insert(rows);
    if (inserted.error) throw inserted.error;

    const page = await view();

    expect(page.results).toHaveLength(50);
    expect(page.results[0]?.answeredOn).toBe(today());
  });

  it("is empty for a user with no results and never shows another user's results", async () => {
    await insertResult(userA.id);

    const mine = await view();
    const theirs = await view({}, clientB, userB);

    expect(mine.results).toHaveLength(1);
    expect(theirs.results).toEqual([]);
    expect(theirs.platforms).toEqual([]);
  });

  it('answers a load failure instead of throwing', async () => {
    const { client } = createFakeTablesClient({ throwOn: ['external_results:select'] });

    const result = await getExternalResults(client, 'fake-user', {}, new Date());

    expect(result).toEqual({ ok: false, error: 'load_failed' });
  });
});

describe('CA-60 — delete an external result', () => {
  it('asks for confirmation on the page, deletes the row and recalculates the domain', async () => {
    const id = await insertResult(userA.id);
    expect(await performance(clientA, userA.id, 'banco_dados')).toMatchObject({ answered: 20 });
    const confirming = await view({ confirm: 'delete', id });
    expect(confirming.confirmDelete?.id).toBe(id);

    const outcome = await run(() => deleteExternalResult(INITIAL_FORM_STATE, form({ id })));

    expect(outcome).toEqual({ redirect: '/questions/external?deleted=1' });
    expect(await resultRows(userA.id)).toEqual([]);
    expect(await performance(clientA, userA.id, 'banco_dados')).toBeNull();
    expect((await view({ deleted: '1' })).notice).toBe('Lançamento excluído');
  });

  it('answers "Lançamento não encontrado" for a missing id and for another user\'s id, deleting nothing', async () => {
    const othersId = await insertResult(userB.id);

    const missing = await run(() =>
      deleteExternalResult(INITIAL_FORM_STATE, form({ id: crypto.randomUUID() })),
    );
    const others = await run(() =>
      deleteExternalResult(INITIAL_FORM_STATE, form({ id: othersId })),
    );

    for (const outcome of [missing, others]) {
      expect(outcome).toMatchObject({
        state: { status: 'error', message: 'Lançamento não encontrado' },
      });
    }
    expect(await resultRows(userB.id)).toHaveLength(1);
  });

  it("flags confirmNotFound for a missing id and clears it for the user's own id", async () => {
    const own = await insertResult(userA.id);

    const missing = await view({ confirm: 'delete', id: crypto.randomUUID() });
    const found = await view({ confirm: 'delete', id: own });

    expect(missing).toMatchObject({ confirmDelete: null, confirmNotFound: true });
    expect(found.confirmNotFound).toBe(false);
    expect(found.confirmDelete?.id).toBe(own);
  });
});
