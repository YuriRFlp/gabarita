import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  deleteUserBankData,
  generatedJson,
  importPaperAs,
  purgeFictitiousBank,
  toRaw,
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
import { confirmImport } from './confirm-import';
import { getImportPreview } from './get-import-preview';
import { getPendingGenerated } from './get-pending-generated';
import { getPractice } from './get-practice';
import { getQuestionBank } from './get-question-bank';
import { reviewGenerated } from './review-generated';
import { startGeneratedQuestions } from './start-generated-questions';
import { submitAIResponse } from './submit-ai-response';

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
  await deleteUserBankData(admin, userA.id);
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

const CA23_FORM = {
  topicId: 'ia_ml',
  subtopicId: '',
  examBoardId: 'cebraspe',
  format: 'true_false',
  quantity: '5',
};

async function startRequest(fields: Record<string, string> = CA23_FORM): Promise<string> {
  const outcome = await run(() => startGeneratedQuestions(INITIAL_FORM_STATE, form(fields)));
  if (!('redirect' in outcome)) throw new Error('expected a redirect');
  return outcome.redirect.replace('/questions/import/', '');
}

async function startAndPaste(json: unknown = generatedJson({ topicId: 'ia_ml', quantity: 5 })) {
  const requestId = await startRequest();
  await run(() =>
    submitAIResponse(INITIAL_FORM_STATE, form({ requestId, rawResponse: toRaw(json) })),
  );
  return requestId;
}

async function importGenerated(): Promise<string> {
  const requestId = await startAndPaste();
  const outcome = await run(() =>
    confirmImport(INITIAL_FORM_STATE, form({ requestId, sampleChecked: 'on' })),
  );
  expect(outcome).toEqual({ redirect: '/questions?imported=5&batch=generated' });
  return requestId;
}

async function generatedRows() {
  const { data, error } = await admin
    .from('questions')
    .select('*, question_topics(topic_id)')
    .like('statement', 'Item fictício%')
    .order('created_at');
  if (error) throw error;
  return data;
}

async function practiceCount(topicId: string, boardId: string): Promise<number> {
  const practice = await getPractice(
    clientA,
    userA.id,
    { topic: topicId, board: boardId },
    new Date(),
    () => 0,
  );
  if (!practice.ok || practice.value.kind !== 'practice') throw new Error('practice failed');
  return practice.value.counts.inFilter;
}

async function coverageCourts(topicId: string, boardId: string): Promise<number> {
  const bank = await getQuestionBank(clientA, userA.id, {}, new Date());
  if (!bank.ok) throw new Error('bank failed');
  const row = bank.value.coverage.rows.find((candidate) => candidate.topicId === topicId);
  return row?.cells.find((cell) => cell.examBoardId === boardId)?.courts ?? 0;
}

describe('CA-23 — generate the prompt for original questions', () => {
  it('stores a questions request whose reference holds topic, subtopic, board, format and quantity', async () => {
    const requestId = await startRequest();

    const { data } = await admin.from('ai_requests').select('*').eq('id', requestId).single();

    expect(data).toMatchObject({
      user_id: userA.id,
      type: 'questions',
      mode: 'manual',
      status: 'awaiting_response',
      reference: {
        topic_id: 'ia_ml',
        subtopic_id: null,
        exam_board_id: 'cebraspe',
        format: 'true_false',
        quantity: 5,
      },
    });
    expect(data?.prompt).toContain('ia_ml');
    expect(data?.prompt).toContain('`cebraspe`');
  });

  it('defaults the quantity to 5 and refuses a general topic without creating a request', async () => {
    const defaulted = await startRequest({ ...CA23_FORM, quantity: '' });
    const stored = await admin.from('ai_requests').select('reference').eq('id', defaulted).single();
    expect(stored.data?.reference).toMatchObject({ quantity: 5 });

    const refused = await run(() =>
      startGeneratedQuestions(INITIAL_FORM_STATE, form({ ...CA23_FORM, topicId: 'portugues' })),
    );

    expect(refused).toMatchObject({
      state: {
        status: 'error',
        fieldErrors: { topicId: 'Assuntos gerais ficam para uma versão futura.' },
      },
    });
    const { count } = await admin
      .from('ai_requests')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userA.id);
    expect(count).toBe(1);
  });
});

describe('CA-1 — pasted generated questions that are not JSON', () => {
  it('keeps the raw response, stays awaiting_response and imports nothing', async () => {
    const requestId = await startRequest();
    const truncated = toRaw(generatedJson({ topicId: 'ia_ml', quantity: 5 })).slice(0, -1);

    await run(() =>
      submitAIResponse(INITIAL_FORM_STATE, form({ requestId, rawResponse: truncated })),
    );

    const { data } = await admin.from('ai_requests').select('*').eq('id', requestId).single();
    expect(data).toMatchObject({ raw_response: truncated, status: 'awaiting_response' });
    const preview = await getImportPreview(clientA, userA.id, requestId, new Date());
    expect(preview.ok && preview.value?.stage).toBe('invalid');
    expect(await generatedRows()).toHaveLength(0);
  });
});

describe('CA-25 — import of generated questions', () => {
  it('stores them as unreviewed AI questions without paper or number and closes the request', async () => {
    const requestId = await importGenerated();

    const rows = await generatedRows();
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row).toMatchObject({
        source: 'ai_manual',
        paper_id: null,
        number: null,
        annulled: false,
        exam_board_id: 'cebraspe',
        commentary_source: 'ai_manual',
        reviewed_at: null,
        format: 'true_false',
      });
      expect(row.question_topics).toEqual([{ topic_id: 'ia_ml' }]);
    }
    const request = await admin
      .from('ai_requests')
      .select('status, imported_at')
      .eq('id', requestId)
      .single();
    expect(request.data?.status).toBe('imported');
    expect(request.data?.imported_at).not.toBeNull();
  });

  it('refuses a response with a different quantity from the one requested', async () => {
    const requestId = await startAndPaste(generatedJson({ topicId: 'ia_ml', quantity: 4 }));

    const outcome = await run(() =>
      confirmImport(INITIAL_FORM_STATE, form({ requestId, sampleChecked: 'on' })),
    );

    expect(outcome).toMatchObject({ state: { status: 'error' } });
    expect(await generatedRows()).toHaveLength(0);
  });
});

describe('CA-26 — unreviewed generated questions', () => {
  it('stay out of practice and coverage and show up as pending', async () => {
    const eligibleBefore = await getQuestionBank(clientA, userA.id, {}, new Date());
    const coverageBefore = await coverageCourts('ia_ml', 'cebraspe');
    await importGenerated();

    const pending = await getPendingGenerated(clientA);
    const bank = await getQuestionBank(clientA, userA.id, {}, new Date());

    expect(pending.ok && pending.value).toHaveLength(5);
    if (!bank.ok || !eligibleBefore.ok) throw new Error('bank failed');
    expect(bank.value.totals.pendingGenerated).toBe(
      eligibleBefore.value.totals.pendingGenerated + 5,
    );
    expect(bank.value.totals.eligibleQuestions).toBe(eligibleBefore.value.totals.eligibleQuestions);
    expect(bank.value.totals.storedQuestions).toBe(eligibleBefore.value.totals.storedQuestions + 5);
    expect(await coverageCourts('ia_ml', 'cebraspe')).toBe(coverageBefore);
    expect(await practiceCount('ia_ml', 'cebraspe')).toBe(0);
  });
});

describe('CA-27 — review of generated questions', () => {
  it('"Marcar como revisada" sets reviewed_at and the question counts in practice and coverage', async () => {
    await importGenerated();
    const [first] = await generatedRows();
    const coverageBefore = await coverageCourts('ia_ml', 'cebraspe');

    const outcome = await run(() =>
      reviewGenerated(INITIAL_FORM_STATE, form({ questionId: first!.id, intent: 'approve' })),
    );

    expect(outcome).toEqual({ redirect: '/questions/review?reviewed=1' });
    const after = await admin.from('questions').select('reviewed_at').eq('id', first!.id).single();
    expect(after.data?.reviewed_at).not.toBeNull();
    expect(await practiceCount('ia_ml', 'cebraspe')).toBe(1);
    expect(await coverageCourts('ia_ml', 'cebraspe')).toBe(coverageBefore + 1);
  });

  it('"Excluir" deletes the unreviewed question and its topics', async () => {
    await importGenerated();
    const [first] = await generatedRows();

    const outcome = await run(() =>
      reviewGenerated(INITIAL_FORM_STATE, form({ questionId: first!.id, intent: 'delete' })),
    );

    expect(outcome).toEqual({ redirect: '/questions/review?deleted=1' });
    expect(await generatedRows()).toHaveLength(4);
    const topics = await admin
      .from('question_topics')
      .select('question_id')
      .eq('question_id', first!.id);
    expect(topics.data).toEqual([]);
  });

  it('refuses to delete a question that was already reviewed', async () => {
    await importGenerated();
    const [first] = await generatedRows();
    await run(() =>
      reviewGenerated(INITIAL_FORM_STATE, form({ questionId: first!.id, intent: 'approve' })),
    );

    const outcome = await run(() =>
      reviewGenerated(INITIAL_FORM_STATE, form({ questionId: first!.id, intent: 'delete' })),
    );

    expect(outcome).toMatchObject({
      state: { status: 'error', message: 'Esta questão já foi revisada.' },
    });
    expect(await generatedRows()).toHaveLength(5);
  });

  it('refuses to review or delete a question that did not come from the AI', async () => {
    const { paperId } = await importPaper();
    const paperQuestion = await admin
      .from('questions')
      .select('id')
      .eq('paper_id', paperId)
      .limit(1)
      .single();
    const id = paperQuestion.data!.id;

    for (const intent of ['approve', 'delete']) {
      const outcome = await run(() =>
        reviewGenerated(INITIAL_FORM_STATE, form({ questionId: id, intent })),
      );
      expect(outcome).toMatchObject({
        state: {
          status: 'error',
          message: 'Só questões inéditas geradas por IA passam por esta revisão.',
        },
      });
    }
    const still = await admin.from('questions').select('reviewed_at').eq('id', id).single();
    expect(still.data?.reviewed_at).toBeNull();
  });
});

function importPaper() {
  return importPaperAs(clientA, l1Json());
}
