import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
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
  type TestUser,
} from '#factories/users';
import { getTutorAvailability } from './get-tutor-availability';
import { getTutoringSelection, type TutoringSelection } from './get-tutoring-selection';

const admin = createAdminClient();
let userA: TestUser;
let userB: TestUser;
let clientA: DbClient;
let rows: TutorQuestions;
let answerIds: { q1: string; q2: string };

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  clientA = await signInAs(userA);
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
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    await deleteSettings(admin, user.id);
  }
  const now = Date.now();
  const [q1, q2] = await insertAnswers(admin, userA.id, [
    { questionId: rows.q1, answer: 'B', correct: false, answeredAt: new Date(now - 60_000) },
    {
      questionId: rows.q2,
      answer: 'C',
      correct: true,
      confidence: 'guess',
      answeredAt: new Date(now - 30_000),
    },
    { questionId: rows.q3, answer: 'A', correct: true, confidence: 'certain' },
    { questionId: rows.q5, answer: 'B', correct: false },
  ]);
  answerIds = { q1: q1!, q2: q2! };
  await insertAnswers(admin, userB.id, [{ questionId: rows.q3, answer: 'D', correct: false }]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function selection(
  params: Record<string, string> = {},
): Promise<Extract<TutoringSelection, { kind: 'ready' }>> {
  const result = await getTutoringSelection(clientA, userA.id, params, new Date());
  if (!result.ok || result.value.kind !== 'ready') throw new Error('selection not ready');
  return result.value;
}

describe('getTutoringSelection (CA-10)', () => {
  it('lists only the user’s qualifying answers, newest first, with the list labels', async () => {
    const result = await selection();

    expect(result.candidates.map((candidate) => candidate.questionId)).toEqual([rows.q2, rows.q1]);
    expect(result.candidates[1]).toMatchObject({
      answerId: answerIds.q1,
      outcome: 'wrong',
      statementExcerpt:
        'Enunciado fictício do tutor: qual forma normal elimina dependências parciais?',
      topicNames: ['Banco de dados e SQL'],
      checked: false,
    });
    expect(result.candidates[0]).toMatchObject({ outcome: 'correct_guess' });
    expect(result.maxQuestions).toBe(10);
    expect(result.explained).toBeNull();
  });

  it('leaves out the questions of an imported tutoring, but not of an open or discarded one', async () => {
    const imported = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1],
      answerIds: [answerIds.q1],
      status: 'imported',
    });
    const open = await insertTutoringRequest(clientA, {
      questionIds: [rows.q2],
      answerIds: [answerIds.q2],
    });
    await insertTutoringRequest(clientA, {
      questionIds: [rows.q2],
      answerIds: [answerIds.q2],
      status: 'discarded',
    });

    const result = await selection();

    expect(result.candidates.map((candidate) => candidate.questionId)).toEqual([rows.q2]);
    expect(result.openRequests).toEqual([
      { id: open, href: `/questions/tutor/${open}`, createdAt: expect.any(Date) },
    ]);
    expect(result.imported).toEqual([
      {
        id: imported,
        href: `/questions/tutor/${imported}`,
        createdAt: expect.any(Date),
        importedAt: expect.any(Date),
        questionCount: 1,
      },
    ]);
  });

  it('does not count another user’s imported tutoring', async () => {
    const clientB = await signInAs(userB);
    await insertTutoringRequest(clientB, {
      questionIds: [rows.q1],
      answerIds: [crypto.randomUUID()],
      status: 'imported',
    });

    const result = await selection();

    expect(result.candidates.map((candidate) => candidate.questionId)).toContain(rows.q1);
    expect(result.imported).toEqual([]);
  });

  it('lists at most the latest 20 imported tutorings', async () => {
    for (let n = 0; n < 21; n += 1) {
      await insertTutoringRequest(clientA, {
        questionIds: [crypto.randomUUID()],
        answerIds: [crypto.randomUUID()],
        status: 'imported',
      });
    }

    expect((await selection()).imported).toHaveLength(20);
  });
});

describe('getTutoringSelection with ?q= (CA-22)', () => {
  it('checks the question of ?q= when it is a candidate', async () => {
    const result = await selection({ q: rows.q1 });

    expect(result.candidates.find((candidate) => candidate.questionId === rows.q1)?.checked).toBe(
      true,
    );
    expect(result.candidates.filter((candidate) => candidate.checked)).toHaveLength(1);
  });

  it('reports a question already explained, with the link to its tutoring', async () => {
    const imported = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1],
      answerIds: [answerIds.q1],
      status: 'imported',
    });

    const result = await selection({ q: rows.q1 });

    expect(result.explained).toEqual({
      questionId: rows.q1,
      importedAt: expect.any(Date),
      href: `/questions/tutor/${imported}`,
    });
    expect(result.candidates.some((candidate) => candidate.checked)).toBe(false);
  });

  it('ignores a ?q= that is not a candidate or not an id', async () => {
    for (const q of [rows.q3, rows.q5, 'not-an-id']) {
      const result = await selection({ q });
      expect(result.candidates.some((candidate) => candidate.checked)).toBe(false);
      expect(result.explained).toBeNull();
    }
  });
});

describe('outside the manual mode (CA-13)', () => {
  it.each([
    ['off', 'A IA está desligada. O tutor de erros não está disponível.'],
    ['api', 'O modo API ainda não está disponível.'],
  ] as const)('mode %s: no list, only the notice', async (mode, message) => {
    await setAIMode(admin, userA.id, mode);

    expect(await getTutoringSelection(clientA, userA.id, {}, new Date())).toEqual({
      ok: true,
      value: { kind: 'unavailable', message },
    });
    expect(await getTutorAvailability(clientA, userA.id)).toEqual({
      ok: true,
      value: { available: false, mode, message },
    });
  });

  it('manual mode, also without a settings row, makes the tutor available', async () => {
    expect(await getTutorAvailability(clientA, userA.id)).toEqual({
      ok: true,
      value: { available: true, mode: 'manual' },
    });
  });
});
