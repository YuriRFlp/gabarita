import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  createTutorQuestions,
  deleteTutorQuestions,
  insertAnswers,
  insertTutoringRequest,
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
import { INITIAL_TUTORING_FORM_STATE, TUTORING_FIELDS, type TutoringFormState } from './form-state';
import { startErrorTutoring } from './start-error-tutoring';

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
let userB: TestUser;
let storeA: CookieStore;
let rows: TutorQuestions;
let answerIds: { q1: string; q2: string; q3: string };

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  storeA = createCookieStore();
  await signInIntoStore(storeA, userA);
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
  }
  const now = Date.now();
  const [q1, q2, q3] = await insertAnswers(admin, userA.id, [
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
  answerIds = { q1: q1!, q2: q2!, q3: q3! };
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Outcome = { redirect: string } | { state: TutoringFormState };

async function start(questionIds: ReadonlyArray<string>): Promise<Outcome> {
  const form = new FormData();
  for (const id of questionIds) form.append(TUTORING_FIELDS.question, id);
  try {
    return { state: await startErrorTutoring(INITIAL_TUTORING_FORM_STATE, form) };
  } catch (error) {
    if (error instanceof Redirect) return { redirect: error.destination };
    throw error;
  }
}

async function requestsOfA() {
  const { data, error } = await admin.from('ai_requests').select('*').eq('user_id', userA.id);
  if (error) throw error;
  return data;
}

describe('startErrorTutoring (CA-12)', () => {
  it('stores the manual request with the pack and the reference, and opens its page', async () => {
    const outcome = await start([rows.q1, rows.q2, rows.q3]);

    const requests = await requestsOfA();
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(outcome).toEqual({ redirect: `/questions/tutor/${request.id}` });
    expect(request).toMatchObject({
      type: 'error_tutoring',
      mode: 'manual',
      status: 'awaiting_response',
      raw_response: null,
      reference: {
        skill: 'error-tutor',
        skill_version: '1.0.0',
        question_ids: [rows.q1, rows.q2, rows.q3],
        answer_ids: [answerIds.q1, answerIds.q2, answerIds.q3],
      },
    });
    const prompt = request.prompt;
    expect(prompt).toContain('- Skill: error-tutor');
    expect(prompt).toContain('- Versão da skill: 1.0.0');
    const positions = [rows.q1, rows.q2, rows.q3].map((id) => prompt.indexOf(`\`${id}\``));
    expect(positions.every((position) => position > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(prompt).toContain('- Resposta do usuário: marcou B');
    expect(prompt).toContain('- Resposta do usuário: acertou no chute');
    expect(prompt).toContain('- Resposta do usuário: marcou D');
    expect(prompt).toContain('    - normalização');
    expect(prompt).not.toContain(userA.id);
    expect(prompt).not.toContain(userA.email);
  });

  it('keeps the chosen order and counts a repeated id once', async () => {
    await start([rows.q3, rows.q1, rows.q3]);

    const [request] = await requestsOfA();
    expect(request?.reference).toMatchObject({
      question_ids: [rows.q3, rows.q1],
      answer_ids: [answerIds.q3, answerIds.q1],
    });
  });

  it.each([
    ['nothing chosen', () => [], 'Escolha pelo menos 1 questão.'],
    [
      'more than 10',
      () => Array.from({ length: 11 }, () => crypto.randomUUID()),
      'Escolha até 10 questões.',
    ],
    [
      'a question that is not a candidate (preliminary key)',
      () => [rows.q1, rows.q5],
      'Uma das questões escolhidas não está mais disponível. Atualize a lista.',
    ],
    [
      'something that is not an id',
      () => ['not-an-id'],
      'Uma das questões escolhidas não está mais disponível. Atualize a lista.',
    ],
  ])('refuses %s without creating a request (CA-9)', async (_case, ids, message) => {
    const chosen = ids();

    const outcome = await start(chosen);

    expect(outcome).toEqual({ state: { status: 'error', message, selected: chosen } });
    expect(await requestsOfA()).toEqual([]);
  });

  it('refuses a question answered only by another user', async () => {
    await insertAnswers(admin, userB.id, [{ questionId: rows.q5, answer: 'B', correct: false }]);
    await admin.from('answers').delete().eq('user_id', userA.id).eq('question_id', rows.q1);
    await insertAnswers(admin, userB.id, [{ questionId: rows.q1, answer: 'B', correct: false }]);

    const outcome = await start([rows.q1]);

    expect(outcome).toMatchObject({
      state: { message: 'Uma das questões escolhidas não está mais disponível. Atualize a lista.' },
    });
    expect(await requestsOfA()).toEqual([]);
  });

  it('refuses a question that already has an imported tutoring', async () => {
    const clientA = await signInAs(userA);
    await insertTutoringRequest(clientA, {
      questionIds: [rows.q2],
      answerIds: [answerIds.q2],
      status: 'imported',
    });

    const outcome = await start([rows.q2]);

    expect(outcome).toMatchObject({
      state: { message: 'Uma das questões escolhidas não está mais disponível. Atualize a lista.' },
    });
    expect((await requestsOfA()).filter((row) => row.status === 'awaiting_response')).toEqual([]);
  });
});

describe('startErrorTutoring outside the manual mode (CA-13)', () => {
  it.each([
    ['off', 'A IA está desligada. O tutor de erros não está disponível.'],
    ['api', 'O modo API ainda não está disponível.'],
  ] as const)('refuses in mode %s without writing', async (mode, message) => {
    await setAIMode(admin, userA.id, mode);

    const outcome = await start([rows.q1]);

    expect(outcome).toMatchObject({ state: { status: 'error', message } });
    expect(await requestsOfA()).toEqual([]);
  });
});
