import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTopicMap, type TopicMap } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import { createQuestion } from '#factories/answers';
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
import { answerQuestion } from './answer-question';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { getPractice } from './get-practice';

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
const extraQuestions: string[] = [];
let userA: TestUser;
let storeA: CookieStore;
let clientA: DbClient;
let paperId: string;
/** Question 44 covers redes and banco_dados; 41 only banco_dados; 47 is annulled. */
const ids: Record<number, string> = {};

beforeAll(async () => {
  userA = await createUser(admin);
  storeA = createCookieStore();
  await signInIntoStore(storeA, userA);
  clientA = await signInAs(userA);
});

afterAll(async () => {
  await purgeFictitiousBank(admin);
  for (const id of extraQuestions) await admin.from('questions').delete().eq('id', id);
  await deleteUserBankData(admin, userA.id);
  await deleteUser(admin, userA.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(storeA);
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  const json = l1Json();
  const question44 = json.questions.find((question) => question.number === 44)!;
  (question44.topics as Array<Record<string, unknown>>).push({
    topic_id: 'banco_dados',
    subtopic: null,
  });
  ({ paperId } = await importPaperAs(clientA, json));
  for (const number of [41, 42, 44, 47])
    ids[number] = await questionIdOfNumber(admin, paperId, number);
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

async function setOutdated(questionId: string, outdated: boolean) {
  const { error } = await admin
    .from('questions')
    .update({
      outdated_reason: outdated ? 'Cobra a versão 2013 da norma fictícia NF-1' : null,
      outdated_replaced_by: outdated ? 'NF-1:2022' : null,
      outdated_at: outdated ? new Date().toISOString() : null,
    })
    .eq('id', questionId);
  if (error) throw error;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function answer(questionId: string, fields: Record<string, string>, shownAt = new Date()) {
  return run(() =>
    answerQuestion(
      INITIAL_FORM_STATE,
      form({ questionId, shownAt: shownAt.toISOString(), topic: 'banco_dados', ...fields }),
    ),
  );
}

async function answerRows() {
  const { data, error } = await admin.from('answers').select('*').eq('user_id', userA.id);
  if (error) throw error;
  return data;
}

async function performance(topicId: string) {
  const { data, error } = await clientA
    .from('v_topic_performance')
    .select('answered, firm_correct, mastery_rate')
    .eq('user_id', userA.id)
    .eq('topic_id', topicId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function mapEntry(map: TopicMap, topicId: string) {
  return map.entries.find((entry) => entry.topic.id === topicId);
}

describe('CA-33 — answering a multiple choice question', () => {
  it('stores a correct answer with letter, confidence and time, without session or mock exam', async () => {
    const outcome = await answer(
      ids[41]!,
      { intent: 'answer', answer: 'B', confidence: 'certain' },
      new Date(Date.now() - 30_000),
    );

    const rows = await answerRows();
    expect(rows).toHaveLength(1);
    expect(outcome).toEqual({
      redirect: `/questions/practice?topic=banco_dados&answer=${rows[0]!.id}`,
    });
    expect(rows[0]).toMatchObject({
      question_id: ids[41],
      answer: 'B',
      correct: true,
      confidence: 'certain',
      session_id: null,
      mock_exam_id: null,
    });
    expect(rows[0]!.time_sec).toBeGreaterThanOrEqual(30);
    expect(rows[0]!.time_sec).toBeLessThan(40);
  });

  it('stores a wrong answer as correct = false', async () => {
    await answer(ids[41]!, { intent: 'answer', answer: 'C', confidence: 'doubt' });

    expect(await answerRows()).toMatchObject([
      { answer: 'C', correct: false, confidence: 'doubt' },
    ]);
  });

  it('creates the review card of a wrong answer (SPEC-023 CA-3)', async () => {
    await answer(ids[41]!, { intent: 'answer', answer: 'C', confidence: 'guess' });

    const { count } = await admin
      .from('cards')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userA.id);
    expect(count).toBe(1);
  });

  it('answers "Escolha a confiança" and stores nothing when no confidence is chosen', async () => {
    const outcome = await answer(ids[41]!, { intent: 'answer', answer: 'B' });

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        message: 'Escolha a confiança',
        fieldErrors: { confidence: 'Escolha a confiança' },
      },
    });
    expect(await answerRows()).toEqual([]);
  });

  it('refuses an annulled question, a missing one and an unreviewed generated one', async () => {
    const generated = await admin
      .from('questions')
      .insert({
        exam_board_id: 'cebraspe',
        format: 'true_false',
        statement: 'Item fictício não revisado para a prática',
        answer_key: 'E',
        source: 'ai_manual',
      })
      .select('id')
      .single();
    if (generated.error) throw generated.error;

    const annulled = await answer(ids[47]!, {
      intent: 'answer',
      answer: 'B',
      confidence: 'certain',
    });
    const missing = await answer(crypto.randomUUID(), {
      intent: 'answer',
      answer: 'B',
      confidence: 'certain',
    });
    const unreviewed = await answer(generated.data.id, {
      intent: 'answer',
      answer: 'E',
      confidence: 'certain',
    });

    expect(annulled).toMatchObject({
      state: { status: 'error', message: 'Esta questão não está disponível para a prática.' },
    });
    expect(missing).toMatchObject({
      state: { status: 'error', message: 'Questão não encontrada.' },
    });
    expect(unreviewed).toMatchObject({
      state: { status: 'error', message: 'Esta questão não está disponível para a prática.' },
    });
    expect(await answerRows()).toEqual([]);
  });

  it('refuses an outdated question', async () => {
    await setOutdated(ids[41]!, true);

    const outcome = await answer(ids[41]!, {
      intent: 'answer',
      answer: 'B',
      confidence: 'certain',
    });

    expect(outcome).toMatchObject({ state: { status: 'error' } });
    expect(await answerRows()).toEqual([]);
  });
});

describe('CA-34 — leaving a question blank', () => {
  it('stores answer, correct and confidence as null for a true/false question', async () => {
    const trueFalse = await createQuestion(admin, ['banco_dados']);
    extraQuestions.push(trueFalse);

    await answer(trueFalse, { intent: 'blank', confidence: 'certain' });

    expect(await answerRows()).toMatchObject([
      { question_id: trueFalse, answer: null, correct: null, confidence: null },
    ]);
  });

  it('refuses a blank answer to a multiple choice question', async () => {
    const outcome = await answer(ids[41]!, { intent: 'blank' });

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Só questões de Certo/Errado podem ficar em branco.' },
    });
    expect(await answerRows()).toEqual([]);
  });
});

describe('CA-37 — practice feeds the domain of the topic', () => {
  it('counts a firm hit in both topics of the question and shows it on the topic map', async () => {
    await answer(ids[44]!, { intent: 'answer', answer: 'B', confidence: 'certain' });

    expect(await performance('banco_dados')).toMatchObject({ answered: 1, firm_correct: 1 });
    expect(await performance('redes')).toMatchObject({ answered: 1, firm_correct: 1 });
    const map = await getTopicMap(clientA, userA.id, {
      view: 'list',
      category: 'all',
      profile: 'all',
      sort: 'urgency',
    });
    if (!map.ok) throw new Error('map failed');
    expect(mapEntry(map.value, 'banco_dados')?.mastery).toMatchObject({
      kind: 'measured',
      answered: 1,
      firmCorrect: 1,
    });
    expect(mapEntry(map.value, 'redes')?.mastery.kind).toBe('measured');
  });

  it('counts a hit made as a guess as answered but not as firm', async () => {
    await answer(ids[44]!, { intent: 'answer', answer: 'B', confidence: 'guess' });

    expect(await performance('banco_dados')).toMatchObject({ answered: 1, firm_correct: 0 });
    expect(await performance('redes')).toMatchObject({ answered: 1, firm_correct: 0 });
  });
});

describe('CA-66 — an outdated question leaves the firm rate while it is marked', () => {
  it('drops the answer from answered and firm_correct, keeps the row and brings it back when unmarked', async () => {
    await answer(ids[41]!, { intent: 'answer', answer: 'B', confidence: 'certain' });
    const before = await answerRows();
    expect(await performance('banco_dados')).toMatchObject({ answered: 1, firm_correct: 1 });

    await setOutdated(ids[41]!, true);

    expect(await performance('banco_dados')).toBeNull();
    expect(await answerRows()).toEqual(before);

    await setOutdated(ids[41]!, false);

    expect(await performance('banco_dados')).toMatchObject({ answered: 1, firm_correct: 1 });
    expect(await answerRows()).toEqual(before);
  });
});

describe('practice reader', () => {
  async function practice(searchParams: Record<string, string>) {
    const result = await getPractice(clientA, userA.id, searchParams, new Date(), () => 0);
    if (!result.ok || result.value.kind !== 'practice') throw new Error('practice failed');
    return result.value;
  }

  it('offers an eligible question of the topic and keeps the filter for the next one', async () => {
    const view = await practice({ topic: 'banco_dados', board: 'fcc' });

    expect(view.counts.inFilter).toBe(4);
    expect(view.counts.neverAnswered).toBe(4);
    expect(view.question).not.toBeNull();
    expect(view.question).not.toHaveProperty('answerKey');
    expect(view.nextHref).toBe('/questions/practice?topic=banco_dados&board=fcc');
  });

  it('shows the correction of the answer with the key, the commentary label and no secrets before', async () => {
    await answer(ids[42]!, { intent: 'answer', answer: 'C', confidence: 'doubt', topic: 'redes' });
    const [row] = await answerRows();

    const view = await practice({ topic: 'redes', answer: row!.id });

    expect(view.feedback).toMatchObject({
      result: 'wrong',
      answer: 'C',
      answerKey: 'B',
      commentaryByAI: true,
      preliminaryKey: false,
    });
  });

  it('flags the preliminary key of the paper in the correction', async () => {
    await admin.from('papers').update({ answer_key_status: 'preliminary' }).eq('id', paperId);
    await answer(ids[42]!, {
      intent: 'answer',
      answer: 'B',
      confidence: 'certain',
      topic: 'redes',
    });
    const [row] = await answerRows();

    const view = await practice({ topic: 'redes', answer: row!.id });

    expect(view.feedback?.preliminaryKey).toBe(true);
    expect(view.counts.inFilter).toBeGreaterThan(0);
  });

  it('proposes the ways out when the filter is empty', async () => {
    // A real board may have questions of this topic when the local database holds loaded papers.
    const board = {
      id: 'fictitious_board',
      name: 'Banca Fictícia',
      default_format: 'multiple_choice' as const,
    };
    const { error } = await admin.from('exam_boards').upsert(board);
    if (error) throw error;
    try {
      const view = await practice({ topic: 'banco_dados', board: board.id });

      expect(view.question).toBeNull();
      expect(view.counts.inFilter).toBe(0);
      expect(view.emptyState.widenToOtherAgenciesHref).toContain('layer=all_agencies');
    } finally {
      const removed = await admin.from('exam_boards').delete().eq('id', board.id);
      if (removed.error) console.warn('Fictitious board left behind', removed.error);
    }
  });

  it('ignores an unknown topic with a notice and asks for a topic', async () => {
    const result = await getPractice(clientA, userA.id, { topic: 'nao_existe' }, new Date());

    expect(result.ok && result.value.kind).toBe('choose_topic');
    expect(result.ok && result.value.warnings).toHaveLength(1);
  });
});

describe('CA-74 — the drawn question', () => {
  const drawn = async () => {
    const result = await getPractice(clientA, userA.id, { topic: 'banco_dados' }, new Date());
    if (!result.ok || result.value.kind !== 'practice') throw new Error('Arrange failed');
    return result.value.question!.id;
  };

  it('stays the same on every reload until an answer is stored', async () => {
    const first = await drawn();
    for (let reload = 0; reload < 5; reload += 1) expect(await drawn()).toBe(first);

    await answer(first, { intent: 'answer', answer: 'B', confidence: 'certain' });

    expect(await drawn()).not.toBe(first);
  });
});
