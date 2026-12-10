import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  FICTITIOUS_AGENCY,
  L1_POSITION,
  deleteUserBankData,
  hashOf,
  insertExistingQuestion,
  purgeFictitiousBank,
  setAIMode,
  toRaw,
} from '#factories/question-bank';
import { l1Batch, l1Json, l2Json } from '#factories/question-batches';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { INITIAL_FORM_STATE, type FormState } from './form-state';
import { confirmImport } from './confirm-import';
import { discardImport } from './discard-import';
import { getImportPreview } from './get-import-preview';
import { getImportStart } from './get-import-start';
import { startPaperImport } from './start-paper-import';
import { submitAIResponse } from './submit-ai-response';

const context = vi.hoisted(() => ({
  store: undefined as CookieStore | undefined,
  hideExistingHashes: false,
}));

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
// Simulates a preview that went stale: another session stored the content between the preview and the import.
vi.mock('../data/questions-repository', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/questions-repository')>();
  return {
    ...original,
    findExistingHashes: (...args: Parameters<typeof original.findExistingHashes>) =>
      context.hideExistingHashes
        ? Promise.resolve({ ok: true as const, value: new Map() })
        : original.findExistingHashes(...args),
  };
});

const admin = createAdminClient();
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
  await purgeFictitiousBank(admin);
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteUser(admin, user.id);
  }
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(storeA);
  context.hideExistingHashes = false;
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  await admin.from('settings').delete().eq('user_id', userA.id);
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

function requestIdOf(outcome: Outcome): string {
  if (!('redirect' in outcome)) throw new Error('expected a redirect');
  const match = /^\/questions\/import\/([0-9a-f-]{36})$/.exec(outcome.redirect);
  if (!match?.[1]) throw new Error(`unexpected destination ${outcome.redirect}`);
  return match[1];
}

async function startRequest(): Promise<string> {
  return requestIdOf(await run(() => startPaperImport()));
}

async function paste(requestId: string, raw: string, expectedCount = '10'): Promise<Outcome> {
  return run(() =>
    submitAIResponse(INITIAL_FORM_STATE, form({ requestId, rawResponse: raw, expectedCount })),
  );
}

async function startAndPaste(json: unknown = l1Json()): Promise<string> {
  const requestId = await startRequest();
  await paste(requestId, toRaw(json));
  return requestId;
}

function confirm(requestId: string, extra: Record<string, string> = { sampleChecked: 'on' }) {
  return run(() => confirmImport(INITIAL_FORM_STATE, form({ requestId, ...extra })));
}

async function previewOf(requestId: string, client = clientA, userId = userA.id) {
  const result = await getImportPreview(client, userId, requestId, new Date());
  if (!result.ok || result.value === null) throw new Error('preview failed');
  return result.value;
}

async function requestRow(requestId: string) {
  const { data, error } = await admin.from('ai_requests').select('*').eq('id', requestId).single();
  if (error) throw error;
  return data;
}

async function countPapers(): Promise<number> {
  const { count, error } = await admin
    .from('papers')
    .select('id', { count: 'exact', head: true })
    .eq('agency', FICTITIOUS_AGENCY);
  if (error) throw error;
  return count ?? 0;
}

async function countFictitiousQuestions(): Promise<number> {
  const { count, error } = await admin
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .like('statement', 'Enunciado fictício%');
  if (error) throw error;
  return count ?? 0;
}

async function paperQuestions(paperId: string) {
  const { data, error } = await admin
    .from('questions')
    .select('*, question_topics(topic_id, subtopic_id)')
    .eq('paper_id', paperId)
    .order('number');
  if (error) throw error;
  return data;
}

async function importedPaperId(): Promise<string> {
  const { data, error } = await admin
    .from('papers')
    .select('id')
    .eq('agency', FICTITIOUS_AGENCY)
    .single();
  if (error) throw error;
  return data.id;
}

describe('CA-13 — generate the extraction prompt', () => {
  it('stores an awaiting_response paper_extraction request in manual mode and opens its page', async () => {
    await admin.from('papers').insert({
      exam_board_id: 'fcc',
      agency: FICTITIOUS_AGENCY,
      year: 2020,
      position: 'Cargo fictício',
    });

    const requestId = await startRequest();

    const row = await requestRow(requestId);
    expect(row).toMatchObject({
      user_id: userA.id,
      type: 'paper_extraction',
      mode: 'manual',
      status: 'awaiting_response',
      raw_response: null,
    });
    const topics = await admin.from('topics').select('id, category');
    const exams = await admin.from('exams').select('id');
    const boards = await admin.from('exam_boards').select('id');
    const technical = (topics.data ?? []).filter((topic) => topic.category === 'specific');
    const general = (topics.data ?? []).filter((topic) => topic.category === 'general');
    expect(technical).toHaveLength(28);
    expect(boards.data).toHaveLength(7);
    expect(exams.data).toHaveLength(14);
    for (const topic of technical) expect(row.prompt).toContain(topic.id);
    for (const topic of general) expect(row.prompt).not.toMatch(new RegExp(`\\b${topic.id}\\b`));
    for (const board of boards.data ?? []) expect(row.prompt).toContain(board.id);
    for (const exam of exams.data ?? []) expect(row.prompt).toContain(exam.id);
    expect(row.prompt).toContain(FICTITIOUS_AGENCY);
    expect(row.prompt).toContain('"schema_version"');
    expect(row.prompt).toContain('general_topic');
    expect(row.prompt).toContain('figure');
  });

  it('lists the open request on the import start page so it can be resumed', async () => {
    const requestId = await startRequest();

    const start = await getImportStart(clientA, userA.id);

    expect(start.ok && start.value.aiMode).toBe('manual');
    expect(start.ok && start.value.openRequests.map((request) => request.id)).toContain(requestId);
  });
});

describe('CA-14 — AI mode off', () => {
  it('creates no request, answers with the off notice and hides the import start', async () => {
    await setAIMode(admin, userA.id, 'off');

    const outcome = await run(() => startPaperImport());

    expect(outcome).toEqual({
      state: {
        status: 'error',
        message: 'A IA está desligada: importar provas e gerar inéditas fica indisponível.',
        fieldErrors: {},
        values: {},
      },
    });
    const { count } = await admin
      .from('ai_requests')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userA.id);
    expect(count).toBe(0);
    const start = await getImportStart(clientA, userA.id);
    expect(start.ok && start.value.aiMode).toBe('off');
  });
});

describe('CA-1 — pasted text that is not JSON', () => {
  it('keeps the raw response, stays awaiting_response, reports the position and imports nothing', async () => {
    const requestId = await startRequest();
    const truncated = toRaw(l1Json()).slice(0, -1);

    const outcome = await paste(requestId, truncated);

    expect(outcome).toEqual({ redirect: `/questions/import/${requestId}` });
    const row = await requestRow(requestId);
    expect(row.raw_response).toBe(truncated);
    expect(row.status).toBe('awaiting_response');
    expect(row.reference).toEqual({ expected_count: 10 });
    const preview = await previewOf(requestId);
    expect(preview.stage).toBe('invalid');
    if (preview.stage !== 'invalid') return;
    expect(preview.issues[0]).toContain('A resposta colada não é um JSON válido');
    expect(preview.issues[0]).toMatch(/posição \d+/);
    expect(await countPapers()).toBe(0);
    expect(await countFictitiousQuestions()).toBe(0);
  });

  it('asks for the expected count of a paper and stores nothing without it', async () => {
    const requestId = await startRequest();

    const outcome = await run(() =>
      submitAIResponse(INITIAL_FORM_STATE, form({ requestId, rawResponse: toRaw(l1Json()) })),
    );

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        fieldErrors: { expectedCount: expect.stringContaining('quantas questões') },
      },
    });
    expect((await requestRow(requestId)).raw_response).toBeNull();
  });
});

describe('CA-15 — preview of a valid paper', () => {
  it('shows the paper data, 9 new questions (one annulled), 1 skipped for a figure and none in the bank', async () => {
    const requestId = await startAndPaste();

    const preview = await previewOf(requestId);

    expect(preview.stage).toBe('preview');
    if (preview.stage !== 'preview') return;
    expect(preview.paper).toMatchObject({
      examBoardId: 'fcc',
      examBoardName: 'Fundação Carlos Chagas',
      agency: 'TRT-99',
      agencyKind: 'court',
      year: 2024,
      position: L1_POSITION,
      sourceUrl: l1Batch().paper.sourceUrl,
    });
    expect(preview.counts).toEqual({
      newQuestions: 9,
      skipped: { figure: 1, general_topic: 0, other: 0 },
      alreadyInBank: 0,
      annulled: 1,
      outdated: 0,
    });
    expect(preview.blockedMessage).toBeNull();
    expect(preview.warnings.length).toBeGreaterThan(0);
  });

  it('does not show the request of one user to another', async () => {
    const requestId = await startAndPaste();

    const result = await getImportPreview(clientB, userB.id, requestId, new Date());

    expect(result).toEqual({ ok: true, value: null });
  });
});

describe('CA-18 — check sample (integration side)', () => {
  it('shows the same 5 questions on every reload', async () => {
    const requestId = await startAndPaste();

    const first = await previewOf(requestId);
    const second = await previewOf(requestId);

    if (first.stage !== 'preview' || second.stage !== 'preview') throw new Error('no preview');
    expect(first.sample).toHaveLength(5);
    expect(second.sample.map((question) => question.number)).toEqual(
      first.sample.map((question) => question.number),
    );
  });

  it('refuses to import without the sample checked and writes nothing', async () => {
    const requestId = await startAndPaste();

    const outcome = await confirm(requestId, {});

    expect(outcome).toMatchObject({
      state: {
        status: 'error',
        fieldErrors: { sampleChecked: expect.stringContaining('Conferi a amostra') },
      },
    });
    expect(await countPapers()).toBe(0);
    expect((await requestRow(requestId)).status).toBe('awaiting_response');
  });
});

describe('CA-16 — paper already imported', () => {
  it('blocks the preview with the import date', async () => {
    await admin.from('papers').insert({
      exam_board_id: 'fcc',
      agency: FICTITIOUS_AGENCY,
      year: 2024,
      position: L1_POSITION,
    });
    const requestId = await startAndPaste();

    const preview = await previewOf(requestId);

    expect(preview.stage === 'preview' && preview.blockedMessage).toMatch(
      /^Esta prova já foi importada em \d{2}\/\d{2}\/\d{4}\.$/,
    );
  });

  it('does not import it when the confirmation is sent anyway', async () => {
    await admin.from('papers').insert({
      exam_board_id: 'fcc',
      agency: FICTITIOUS_AGENCY,
      year: 2024,
      position: L1_POSITION,
    });
    const requestId = await startAndPaste();

    const outcome = await confirm(requestId);

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Esta prova já foi importada.' },
    });
    expect(await countFictitiousQuestions()).toBe(0);
  });
});

describe('CA-17 — questions already in the bank', () => {
  it('lists two existing questions as already in the bank and counts them in the numbering', async () => {
    const batch = l1Batch();
    for (const number of [41, 42]) {
      const question = batch.questions.find((candidate) => candidate.number === number)!;
      await insertExistingQuestion(admin, await hashOf(question, 'fcc'));
    }
    const requestId = await startAndPaste();

    const preview = await previewOf(requestId);

    expect(preview.stage).toBe('preview');
    if (preview.stage !== 'preview') return;
    expect(preview.counts.alreadyInBank).toBe(2);
    expect(preview.counts.newQuestions).toBe(7);
    expect(preview.alreadyInBank).toHaveLength(2);
    expect(preview.alreadyInBank[0]).toContain('já no banco');
    expect(preview.blockedMessage).toBeNull();
  });

  it('blocks with "Nada a importar" when every question already exists', async () => {
    for (const question of l1Batch().questions) {
      await insertExistingQuestion(admin, await hashOf(question, 'fcc'));
    }
    const requestId = await startAndPaste();

    const preview = await previewOf(requestId);

    expect(preview.stage === 'preview' && preview.blockedMessage).toContain('Nada a importar');
  });
});

describe('CA-19 — import of a valid paper', () => {
  it('writes the paper, 9 questions, their topics and closes the request in one go', async () => {
    const subtopics = await admin
      .from('subtopics')
      .select('id, name')
      .eq('topic_id', 'banco_dados')
      .order('sort_order')
      .limit(1)
      .single();
    if (subtopics.error) throw subtopics.error;
    const json = l1Json();
    (json.questions[0]!.topics as Array<Record<string, unknown>>)[0]!.subtopic =
      subtopics.data.name;
    const requestId = await startAndPaste(json);

    const outcome = await confirm(requestId);

    expect(outcome).toEqual({ redirect: '/questions?imported=9&batch=paper' });
    const paper = await admin.from('papers').select('*').eq('agency', FICTITIOUS_AGENCY).single();
    expect(paper.data).toMatchObject({
      exam_board_id: 'fcc',
      agency_kind: 'court',
      year: 2024,
      position: L1_POSITION,
      answer_key_status: 'final',
    });
    const questions = await paperQuestions(paper.data!.id);
    expect(questions).toHaveLength(9);
    for (const question of questions) {
      expect(question).toMatchObject({
        source: 'past_paper',
        exam_board_id: 'fcc',
        reviewed_at: null,
        outdated_at: null,
      });
      expect(question.content_hash).toMatch(/^v1:[0-9a-f]{64}$/);
      expect(question.question_topics).toHaveLength(1);
    }
    const annulled = questions.find((question) => question.number === 47);
    expect(annulled).toMatchObject({ annulled: true, answer_key: null });
    expect(questions.find((question) => question.number === 41)).toMatchObject({
      annulled: false,
      answer_key: 'B',
      commentary_md: null,
      commentary_source: null,
    });
    expect(questions.find((question) => question.number === 42)).toMatchObject({
      commentary_md: 'Comentário fictício.',
      commentary_source: 'ai_manual',
    });
    expect(questions.find((question) => question.number === 41)?.question_topics[0]).toEqual({
      topic_id: 'banco_dados',
      subtopic_id: subtopics.data.id,
    });
    const request = await requestRow(requestId);
    expect(request.status).toBe('imported');
    expect(request.imported_at).not.toBeNull();
  });
});

describe('CA-20 — atomic import', () => {
  it('writes nothing when the last question collides with a hash stored after the preview', async () => {
    const batch = l1Batch();
    const last = batch.questions.find((candidate) => candidate.number === 50)!;
    await insertExistingQuestion(admin, await hashOf(last, 'fcc'));
    const requestId = await startAndPaste();
    context.hideExistingHashes = true;

    const outcome = await confirm(requestId);

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'A importação não foi concluída; nada foi gravado.' },
    });
    expect(await countPapers()).toBe(0);
    expect(await countFictitiousQuestions()).toBe(0);
    const request = await requestRow(requestId);
    expect(request.status).toBe('awaiting_response');
    expect(request.imported_at).toBeNull();
  });
});

describe('CA-21 — import revalidates the stored response', () => {
  it('ignores a response sent with the form and imports what was stored', async () => {
    const requestId = await startAndPaste();
    const tampered = l1Json();
    tampered.questions = [];

    const outcome = await confirm(requestId, { sampleChecked: 'on', rawResponse: toRaw(tampered) });

    expect(outcome).toEqual({ redirect: '/questions?imported=9&batch=paper' });
  });

  it('refuses to import a stored response that no longer validates', async () => {
    const requestId = await startAndPaste();
    await admin
      .from('ai_requests')
      .update({ raw_response: '{"schema_version": 1' })
      .eq('id', requestId);

    const outcome = await confirm(requestId);

    expect(outcome).toMatchObject({
      state: { status: 'error', message: expect.stringContaining('valide de novo') },
    });
    expect(await countPapers()).toBe(0);
  });

  it('refuses an already imported request without duplicating anything', async () => {
    const requestId = await startAndPaste();
    await confirm(requestId);

    const outcome = await confirm(requestId);

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Esta solicitação já foi concluída.' },
    });
    expect(await countPapers()).toBe(1);
    expect(await countFictitiousQuestions()).toBe(9);
  });

  it('refuses a discarded request', async () => {
    const requestId = await startAndPaste();
    await run(() => discardImport(INITIAL_FORM_STATE, form({ requestId })));

    const outcome = await confirm(requestId);

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Esta solicitação já foi concluída.' },
    });
    expect(await countPapers()).toBe(0);
  });
});

describe('CA-22 — discard', () => {
  it('marks the request as discarded and the page stops accepting a paste or an import', async () => {
    const requestId = await startAndPaste();

    const outcome = await run(() => discardImport(INITIAL_FORM_STATE, form({ requestId })));

    expect(outcome).toEqual({ redirect: `/questions/import/${requestId}` });
    expect((await requestRow(requestId)).status).toBe('discarded');
    const preview = await previewOf(requestId);
    expect(preview).toMatchObject({ stage: 'closed', status: 'discarded' });
    const pasted = await paste(requestId, toRaw(l1Json()));
    expect(pasted).toMatchObject({
      state: { status: 'error', message: 'Esta solicitação já foi concluída.' },
    });
  });

  it('does not discard the request of another user', async () => {
    const requestId = await startAndPaste();
    const storeB = createCookieStore();
    await signInIntoStore(storeB, userB);
    context.store = storeB;

    await run(() => discardImport(INITIAL_FORM_STATE, form({ requestId })));

    expect((await requestRow(requestId)).status).toBe('awaiting_response');
  });
});

describe('CA-62 — paper with a preliminary key and an outdated question (L2)', () => {
  it('shows the status and one outdated question in the preview', async () => {
    const requestId = await startAndPaste(l2Json());

    const preview = await previewOf(requestId);

    expect(preview.stage).toBe('preview');
    if (preview.stage !== 'preview') return;
    expect(preview.paper?.answerKeyStatus).toBe('preliminary');
    expect(preview.counts.outdated).toBe(1);
  });

  it('stores the status and the outdated columns, with midnight of the day in Brasília', async () => {
    const requestId = await startAndPaste(l2Json());

    await confirm(requestId);

    const paper = await admin
      .from('papers')
      .select('answer_key_status')
      .eq('agency', FICTITIOUS_AGENCY)
      .single();
    expect(paper.data?.answer_key_status).toBe('preliminary');
    const questions = await paperQuestions(await importedPaperId());
    const outdated = questions.find((question) => question.number === 42)!;
    expect(outdated.outdated_reason).toBe('Cobra a versão 2013 da norma fictícia NF-1');
    expect(outdated.outdated_replaced_by).toBe('NF-1:2022');
    expect(new Date(outdated.outdated_at!).toISOString()).toBe('2026-11-30T03:00:00.000Z');
    for (const question of questions.filter((candidate) => candidate.number !== 42)) {
      expect([
        question.outdated_reason,
        question.outdated_replaced_by,
        question.outdated_at,
      ]).toEqual([null, null, null]);
    }
  });
});
