import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOfflineSnapshot, getRetentionByTopic, getReview, rateCard } from '@/modules/review';
import type { DbClient } from '@/shared/supabase';
import { createCard, readCardsOf } from '#factories/cards';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  SEED_SUBTOPICS,
  createTutorQuestions,
  deleteTutorQuestions,
  insertAnswers,
  insertTutoringRequest,
  k1For,
  k1Raw,
  subtopicId,
  type TutorQuestions,
} from '#factories/error-tutoring-db';
import { deleteUserBankData, setAIMode } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteSettings,
  deleteUser,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { readSubtopicIndex } from '../data/tutoring-repository';
import { subtopicKey } from '../domain';
import { confirmErrorTutoring } from './confirm-error-tutoring';
import { discardErrorTutoring } from './discard-error-tutoring';
import { INITIAL_TUTORING_FORM_STATE, TUTORING_FIELDS, type TutoringFormState } from './form-state';
import { getTutoring, type Tutoring } from './get-tutoring';
import { getTutoringSelection } from './get-tutoring-selection';
import { startErrorTutoring } from './start-error-tutoring';
import { submitErrorTutoring } from './submit-error-tutoring';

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
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../data/tutoring-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/tutoring-repository')>();
  return { ...actual, readSubtopicIndex: vi.fn(actual.readSubtopicIndex) };
});

const admin = createAdminClient();
let userA: TestUser;
let userB: TestUser;
let storeA: CookieStore;
let clientA: DbClient;
let clientB: DbClient;
let rows: TutorQuestions;
let requestId: string;

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  storeA = createCookieStore();
  await signInIntoStore(storeA, userA);
  clientA = await signInAs(userA);
  clientB = await signInAs(userB);
  rows = await createTutorQuestions(admin);
});

afterAll(async () => {
  await deleteTutorQuestions(admin, rows);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteUser(admin, user.id);
  }
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(storeA);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteSettings(admin, user.id);
    const { error } = await admin.from('cards').delete().eq('user_id', user.id);
    if (error) throw error;
  }
  const now = Date.now();
  await insertAnswers(admin, userA.id, [
    { questionId: rows.q1, answer: 'B', correct: false, answeredAt: new Date(now - 3_000) },
    {
      questionId: rows.q2,
      answer: 'C',
      correct: true,
      confidence: 'guess',
      answeredAt: new Date(now - 2_000),
    },
    { questionId: rows.q3, answer: 'D', correct: false, answeredAt: new Date(now - 1_000) },
  ]);
  const started = await run(() =>
    startErrorTutoring(
      INITIAL_TUTORING_FORM_STATE,
      form({ question: [rows.q1, rows.q2, rows.q3] }),
    ),
  );
  if (!('redirect' in started)) throw new Error('startErrorTutoring did not redirect');
  requestId = started.redirect.split('/').pop()!;
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Outcome = { redirect: string } | { state: TutoringFormState };

async function run(call: () => Promise<TutoringFormState>): Promise<Outcome> {
  try {
    return { state: await call() };
  } catch (error) {
    if (error instanceof Redirect) return { redirect: error.destination };
    throw error;
  }
}

function form(fields: Record<string, string | ReadonlyArray<string>>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of typeof value === 'string' ? [value] : value) data.append(name, item);
  }
  return data;
}

function submit(text: string, id = requestId) {
  return run(() =>
    submitErrorTutoring(
      INITIAL_TUTORING_FORM_STATE,
      form({ [TUTORING_FIELDS.requestId]: id, [TUTORING_FIELDS.response]: text }),
    ),
  );
}

function confirm(cards: ReadonlyArray<string>, id = requestId) {
  return run(() =>
    confirmErrorTutoring(
      INITIAL_TUTORING_FORM_STATE,
      form({ [TUTORING_FIELDS.requestId]: id, [TUTORING_FIELDS.card]: cards }),
    ),
  );
}

function discard(id = requestId) {
  return run(() =>
    discardErrorTutoring(INITIAL_TUTORING_FORM_STATE, form({ [TUTORING_FIELDS.requestId]: id })),
  );
}

const ALL_CARDS = () => [`${rows.q1}:1`, `${rows.q1}:2`, `${rows.q2}:1`];

async function request(id = requestId) {
  const { data, error } = await admin.from('ai_requests').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

async function tutoring(id = requestId, client = clientA, user = userA): Promise<Tutoring | null> {
  const result = await getTutoring(client, user.id, id, new Date());
  if (!result.ok) throw new Error('getTutoring failed');
  return result.value;
}

async function referenceSnapshot() {
  const ids = [rows.q1, rows.q2, rows.q3];
  const [questions, topics, papers] = await Promise.all([
    admin.from('questions').select('*').in('id', ids).order('id'),
    admin.from('question_topics').select('*').in('question_id', ids).order('question_id'),
    admin.from('papers').select('*').in('id', [rows.paperId]),
  ]);
  return { questions: questions.data, topics: topics.data, papers: papers.data };
}

describe('"Conferir" (CA-14)', () => {
  it('stores the response and opens the page, which shows the preview read from raw_response', async () => {
    const outcome = await submit(`\`\`\`json\n${k1Raw(rows)}\n\`\`\``);

    expect(outcome).toEqual({ redirect: `/questions/tutor/${requestId}` });
    expect((await request()).raw_response).toContain(rows.q1);
    const page = await tutoring();
    if (page?.kind !== 'open' || page.check?.ok !== true) throw new Error('no preview');
    const { preview } = page.check;
    expect(preview.cardCount).toBe(3);
    expect(preview.items.map((item) => item.order)).toEqual([1, 2, 3]);
    expect(preview.items[0]).toMatchObject({
      questionId: rows.q1,
      statement: 'Enunciado fictício do tutor: qual forma normal elimina dependências parciais?',
      outdatedSnippet: null,
      cards: [
        {
          checkKey: `${rows.q1}:1`,
          composedBack: 'A segunda forma normal (2FN). (Fonte: Livro Fictício de Bancos, cap. 3)',
        },
        { checkKey: `${rows.q1}:2`, composedBack: 'Atributos atômicos. (Fonte não confirmada)' },
      ],
    });
    expect(preview.items[1]?.cards[0]?.composedBack).toBe(
      'Conceder só o acesso necessário à função. (Fonte não confirmada: Norma Fictícia NF 2:2022, 5.15)',
    );
    expect(preview.items[2]?.cards).toEqual([]);
    expect(JSON.parse(preview.items[2]?.outdatedSnippet ?? '{}')).toMatchObject({
      source_key: rows.sourceKey,
      number: 40,
      outdated: {
        reason: 'A NF 1:2010 foi revista e mudou os processos.',
        replaced_by: 'NF 1:2019',
      },
    });
    expect(page.pastedResponse).toContain(rows.q1);
  });

  it('lists every problem, keeps the text and stores it; pasting again replaces it', async () => {
    const k1 = k1For(rows);
    const broken = {
      ...k1,
      items: k1.items.map((item, position) =>
        position === 0
          ? { ...item, cards: item.cards.map((card) => ({ ...card, subtopic: 'Inexistente' })) }
          : item,
      ),
    };
    const brokenRaw = JSON.stringify(broken);

    const outcome = await submit(brokenRaw);

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        message: 'A resposta do Claude tem problemas. Corrija e confira de novo.',
        pasted: brokenRaw,
      },
    });
    const issues =
      'state' in outcome && outcome.state.status === 'error' ? outcome.state.issues : [];
    expect(issues?.map((issue) => issue.message)).toEqual([
      expect.stringMatching(
        /^Questão 1: o subtópico 'Inexistente' não existe em Banco de dados e SQL\./,
      ),
      expect.stringMatching(
        /^Questão 1: o subtópico 'Inexistente' não existe em Banco de dados e SQL\./,
      ),
    ]);
    expect((await request()).raw_response).toBe(brokenRaw);
    const page = await tutoring();
    expect(page).toMatchObject({ kind: 'open', pastedResponse: brokenRaw, check: { ok: false } });

    await submit(k1Raw(rows));

    expect((await request()).raw_response).toBe(k1Raw(rows));
  });

  it('rejects text that is not JSON with a message in Portuguese', async () => {
    const outcome = await submit('isto não é JSON');

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        issues: [{ message: expect.stringContaining('não é um JSON válido') }],
        pasted: 'isto não é JSON',
      },
    });
  });

  it('does not wipe a stored response with an empty paste', async () => {
    await submit(k1Raw(rows));

    const outcome = await submit('   ');

    expect(outcome).toMatchObject({
      state: { issues: [{ message: 'Cole a resposta do Claude.' }] },
    });
    expect((await request()).raw_response).toBe(k1Raw(rows));
  });

  it.each(['imported', 'discarded'] as const)(
    'refuses a request already %s without writing',
    async (status) => {
      await admin.from('ai_requests').update({ status }).eq('id', requestId);

      const outcome = await submit(k1Raw(rows));

      expect(outcome).toMatchObject({
        state: { status: 'error', message: 'Esta tutoria já foi importada ou descartada.' },
      });
      expect((await request()).raw_response).toBeNull();
    },
  );

  it('answers 404 for another user’s request or one that does not exist', async () => {
    context.store = createCookieStore();
    await signInIntoStore(context.store, userB);

    expect(await submit(k1Raw(rows))).toMatchObject({
      state: { message: 'Tutoria não encontrada.' },
    });
    expect((await request()).raw_response).toBeNull();
    expect(await tutoring(requestId, clientB, userB)).toBeNull();
    expect(await tutoring(crypto.randomUUID())).toBeNull();
    expect(await tutoring('not-an-id')).toBeNull();
  });
});

describe('"Importar" (CA-15)', () => {
  it('writes only the checked cards, in order, and closes the request without touching the bank', async () => {
    await submit(k1Raw(rows));
    const before = await referenceSnapshot();

    const outcome = await confirm([`${rows.q1}:1`, `${rows.q2}:1`]);

    expect(outcome).toEqual({ state: { status: 'imported', created: 2 } });
    const cards = await readCardsOf(admin, userA.id);
    expect(cards).toMatchObject([
      {
        type: 'concept',
        question_id: null,
        subtopic_id: await subtopicId(admin, SEED_SUBTOPICS.normalization),
        front: 'Qual forma normal elimina dependências parciais?',
        back: 'A segunda forma normal (2FN). (Fonte: Livro Fictício de Bancos, cap. 3)',
        source: 'ai_manual',
        user_id: userA.id,
        state: 0,
        reps: 0,
        last_review: null,
        suspended: false,
      },
      {
        type: 'concept',
        question_id: null,
        subtopic_id: await subtopicId(admin, SEED_SUBTOPICS.accessControl),
        front: 'O que diz o princípio do menor privilégio?',
        back: 'Conceder só o acesso necessário à função. (Fonte não confirmada: Norma Fictícia NF 2:2022, 5.15)',
        state: 0,
      },
    ]);
    expect(new Date(cards[0]!.created_at).getTime()).toBeLessThan(
      new Date(cards[1]!.created_at).getTime(),
    );
    expect(await request()).toMatchObject({ status: 'imported', imported_at: expect.any(String) });
    expect(await referenceSnapshot()).toEqual(before);
  });

  it('validates raw_response again instead of trusting the preview', async () => {
    await submit(k1Raw(rows));
    await admin
      .from('ai_requests')
      .update({ raw_response: '{"schema_version": 2}' })
      .eq('id', requestId);

    const outcome = await confirm(ALL_CARDS());

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        message: 'A resposta do Claude tem problemas. Corrija e confira de novo.',
      },
    });
    expect(await readCardsOf(admin, userA.id)).toEqual([]);
    expect((await request()).status).toBe('awaiting_response');
  });

  it('refuses a question explained by another tutoring imported since the preview', async () => {
    await submit(k1Raw(rows));
    await insertTutoringRequest(clientA, {
      questionIds: [rows.q2],
      answerIds: [crypto.randomUUID()],
      status: 'imported',
    });

    const outcome = await confirm(ALL_CARDS());

    expect(outcome).toEqual({
      state: { status: 'error', message: 'A questão 2 já foi explicada em outra tutoria.' },
    });
    expect(await readCardsOf(admin, userA.id)).toEqual([]);
  });

  it('asks to check first when nothing was pasted', async () => {
    expect(await confirm(ALL_CARDS())).toEqual({
      state: { status: 'error', message: 'Cole a resposta do Claude e confira antes de importar.' },
    });
  });

  it('closes the request without cards when every card is unchecked', async () => {
    await submit(k1Raw(rows));

    expect(await confirm([])).toEqual({ state: { status: 'imported', created: 0 } });
    expect((await request()).status).toBe('imported');
  });
});

describe('atomic import (CA-16)', () => {
  it('writes nothing and keeps the request open when a card fails', async () => {
    await submit(k1Raw(rows));
    vi.mocked(readSubtopicIndex).mockResolvedValueOnce({
      ok: true,
      value: new Map([
        [subtopicKey('banco_dados', SEED_SUBTOPICS.normalization.name), crypto.randomUUID()],
        [subtopicKey('seg_gestao', SEED_SUBTOPICS.accessControl.name), crypto.randomUUID()],
      ]),
    });

    const outcome = await confirm(ALL_CARDS());

    expect(outcome).toEqual({
      state: { status: 'error', message: 'Não foi possível importar. Nada foi gravado.' },
    });
    expect(await readCardsOf(admin, userA.id)).toEqual([]);
    expect(await request()).toMatchObject({ status: 'awaiting_response', imported_at: null });
  });

  it('imports once when "Importar" is sent twice at the same time', async () => {
    await submit(k1Raw(rows));

    const outcomes = await Promise.all([confirm(ALL_CARDS()), confirm(ALL_CARDS())]);

    expect(outcomes).toEqual(
      expect.arrayContaining([
        { state: { status: 'imported', created: 3 } },
        { state: { status: 'error', message: 'Esta tutoria já foi importada ou descartada.' } },
      ]),
    );
    expect(await readCardsOf(admin, userA.id)).toHaveLength(3);
  });

  it('answers the CA-14 message to an import after the first one', async () => {
    await submit(k1Raw(rows));
    await confirm(ALL_CARDS());

    expect(await confirm(ALL_CARDS())).toEqual({
      state: { status: 'error', message: 'Esta tutoria já foi importada ou descartada.' },
    });
    expect(await readCardsOf(admin, userA.id)).toHaveLength(3);
  });
});

describe('"Descartar" (CA-18)', () => {
  it('discards the request, shows it as discarded and leaves its questions as candidates', async () => {
    const outcome = await discard();

    expect(outcome).toEqual({ redirect: `/questions/tutor/${requestId}` });
    expect((await request()).status).toBe('discarded');
    expect(await tutoring()).toMatchObject({ kind: 'discarded', id: requestId });
    const selection = await getTutoringSelection(clientA, userA.id, {}, new Date());
    expect(
      selection.ok && selection.value.kind === 'ready'
        ? selection.value.candidates.map((candidate) => candidate.questionId).sort()
        : [],
    ).toEqual([rows.q1, rows.q2, rows.q3].sort());
    expect(
      selection.ok && selection.value.kind === 'ready' && selection.value.openRequests,
    ).toEqual([]);
  });

  it('refuses to discard an imported tutoring', async () => {
    await submit(k1Raw(rows));
    await confirm(ALL_CARDS());

    expect(await discard()).toEqual({
      state: { status: 'error', message: 'Esta tutoria já foi importada ou descartada.' },
    });
    expect((await request()).status).toBe('imported');
  });

  it('does not discard another user’s request', async () => {
    context.store = createCookieStore();
    await signInIntoStore(context.store, userB);

    expect(await discard()).toEqual({
      state: { status: 'error', message: 'Tutoria não encontrada.' },
    });
    expect((await request()).status).toBe('awaiting_response');
  });
});

describe('outside the manual mode (CA-13)', () => {
  it('shows only the notice on the tutoring page and refuses every form without writing', async () => {
    await setAIMode(admin, userA.id, 'off');
    const message = 'A IA está desligada. O tutor de erros não está disponível.';

    expect(await tutoring()).toEqual({ kind: 'unavailable', message });
    expect(await submit(k1Raw(rows))).toMatchObject({ state: { message } });
    expect(await confirm(ALL_CARDS())).toMatchObject({ state: { message } });
    expect(await discard()).toMatchObject({ state: { message } });
    expect(await request()).toMatchObject({ status: 'awaiting_response', raw_response: null });
  });
});

describe('after the import (CA-21)', () => {
  it('shows the explanations read back from raw_response', async () => {
    await submit(k1Raw(rows));
    await confirm(ALL_CARDS());

    const page = await tutoring();

    expect(page).toMatchObject({ kind: 'imported', id: requestId, importedAt: expect.any(Date) });
    if (page?.kind !== 'imported') throw new Error('not imported');
    expect(page.items.map((item) => item.order)).toEqual([1, 2, 3]);
    expect(page.items[0]).toMatchObject({
      questionId: rows.q1,
      statement: 'Enunciado fictício do tutor: qual forma normal elimina dependências parciais?',
      sources: [{ text: 'Livro Fictício de Bancos, cap. 3', certainty: 'confirmed' }],
      sourceUnknown: false,
      outdated: null,
    });
    expect(page.items[0]).toMatchObject({ format: 'multiple_choice', answerKey: 'C' });
    expect(page.items[1]).toMatchObject({ format: 'true_false', answerKey: 'C' });
    expect(page.items[2]).toMatchObject({
      sourceUnknown: true,
      outdated: { replacedBy: 'NF 1:2019' },
    });
  });

  it('puts the cards in the review queue as new ones, behind older new cards, in the offline snapshot and, once reviewed, in the retention of the subtopic’s topic', async () => {
    const day = 86_400_000;
    const older = await createCard(admin, userA.id, {
      subtopic_id: await subtopicId(admin, SEED_SUBTOPICS.sql),
      state: 0,
      stability: 0,
      difficulty: 0,
      scheduled_days: 0,
      reps: 0,
      last_review: null,
      due: new Date(Date.now() - 2 * day).toISOString(),
      created_at: new Date(Date.now() - 2 * day).toISOString(),
    });
    await submit(k1Raw(rows));
    await confirm(ALL_CARDS());
    const tutorCards = (await readCardsOf(admin, userA.id))
      .filter((card) => card.source === 'ai_manual')
      .map((card) => card.id);
    expect(tutorCards).toHaveLength(3);
    const now = new Date();

    const review = await getReview(clientA, userA.id, {}, now);
    if (!review.ok) throw new Error('getReview failed');
    const newCards = review.value.queue.items
      .filter((item) => item.kind === 'new')
      .map((item) => item.cardId);
    expect(newCards.slice(0, 4)).toEqual([older, ...tutorCards]);

    const snapshot = await getOfflineSnapshot(clientA, userA.id, now);
    if (!snapshot.ok) throw new Error('snapshot failed');
    const snapshotIds = snapshot.value.cards.map((entry) => entry.card.id);
    expect(snapshotIds).toEqual(expect.arrayContaining(tutorCards));

    const retentionBefore = await getRetentionByTopic(clientA, userA.id, new Date());
    expect(retentionBefore.ok && retentionBefore.value.has('seg_gestao')).toBe(false);
    const rated = await run(async () => {
      await rateCard(
        { status: 'idle' },
        form({
          cardId: tutorCards[2]!,
          eventId: crypto.randomUUID(),
          rating: '3',
          expectedLastReview: '',
        }),
      );
      return INITIAL_TUTORING_FORM_STATE;
    });
    expect(rated).toEqual({ redirect: '/review?rated=1' });
    const retention = await getRetentionByTopic(clientA, userA.id, new Date());
    expect(retention.ok && retention.value.has('seg_gestao')).toBe(true);
  });
});
