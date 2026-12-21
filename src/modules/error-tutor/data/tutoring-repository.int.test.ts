import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { readCardsOf } from '#factories/cards';
import {
  SEED_SUBTOPICS,
  createTutorQuestions,
  deleteTutorQuestions,
  insertAnswers,
  insertTutoringRequest,
  subtopicId,
  type TutorQuestions,
} from '#factories/error-tutoring-db';
import { deleteUserBankData } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { subtopicKey } from '../domain';
import {
  importErrorTutoring,
  readPackQuestions,
  readSubtopicIndex,
  readTutoredQuestionIds,
  readTutoringAnswers,
} from './tutoring-repository';

const admin = createAdminClient();
let userA: TestUser;
let userB: TestUser;
let clientA: DbClient;
let clientB: DbClient;
let rows: TutorQuestions;

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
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
  for (const user of [userA, userB]) {
    await deleteUserBankData(admin, user.id);
    const { error } = await admin.from('cards').delete().eq('user_id', user.id);
    if (error) throw error;
  }
  const { error } = await admin
    .from('questions')
    .update({ outdated_at: null, outdated_reason: null, outdated_replaced_by: null })
    .eq('id', rows.q1);
  if (error) throw error;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const HOUR = 3_600_000;

describe('readTutoringAnswers', () => {
  it('reads only the user’s answers since the date, newest first, with the facts of the question', async () => {
    const now = Date.now();
    const [oldId, q1Id, q5Id] = await insertAnswers(admin, userA.id, [
      {
        questionId: rows.q1,
        answer: 'B',
        correct: false,
        answeredAt: new Date(now - 40 * 24 * HOUR),
      },
      { questionId: rows.q1, answer: 'B', correct: false, answeredAt: new Date(now - 2 * HOUR) },
      { questionId: rows.q5, answer: 'B', correct: false, answeredAt: new Date(now - HOUR) },
    ]);
    await insertAnswers(admin, userB.id, [{ questionId: rows.q2, answer: 'E', correct: false }]);

    const read = await readTutoringAnswers(clientA, userA.id, {
      since: new Date(now - 31 * 24 * HOUR),
    });

    expect(read.ok && read.value.map((answer) => answer.answerId)).toEqual([q5Id, q1Id]);
    expect(read.ok && read.value.some((answer) => answer.answerId === oldId)).toBe(false);
    expect(read.ok && read.value[1]).toMatchObject({
      questionId: rows.q1,
      answer: 'B',
      correct: false,
      confidence: null,
      question: { annulled: false, outdated: false, preliminaryKey: false },
      topicNames: ['Banco de dados e SQL'],
    });
    expect(read.ok && read.value[0]?.question.preliminaryKey).toBe(true);
  });

  it('flags an outdated question', async () => {
    await insertAnswers(admin, userA.id, [{ questionId: rows.q1, answer: 'B', correct: false }]);
    await admin
      .from('questions')
      .update({
        outdated_at: new Date().toISOString(),
        outdated_reason: 'Norma fictícia revista',
        outdated_replaced_by: 'NF 1:2019',
      })
      .eq('id', rows.q1);

    const read = await readTutoringAnswers(clientA, userA.id, { since: new Date(0) });

    expect(read.ok && read.value[0]?.question.outdated).toBe(true);
  });

  it('reads exactly the answers asked, never another user’s', async () => {
    const [mine] = await insertAnswers(admin, userA.id, [
      { questionId: rows.q2, answer: null, correct: null },
    ]);
    const [theirs] = await insertAnswers(admin, userB.id, [
      { questionId: rows.q2, answer: 'E', correct: false },
    ]);

    const read = await readTutoringAnswers(clientA, userA.id, { answerIds: [mine!, theirs!] });

    expect(read.ok && read.value.map((answer) => answer.answerId)).toEqual([mine]);
    expect(read.ok && read.value[0]).toMatchObject({ answer: null, correct: null });
  });
});

describe('readTutoredQuestionIds', () => {
  it('takes the questions of imported error tutorings only, with the request and the date', async () => {
    const imported = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1, rows.q2],
      answerIds: [crypto.randomUUID(), crypto.randomUUID()],
      status: 'imported',
    });
    await insertTutoringRequest(clientA, {
      questionIds: [rows.q3],
      answerIds: [crypto.randomUUID()],
    });
    await insertTutoringRequest(clientA, {
      questionIds: [rows.q5],
      answerIds: [crypto.randomUUID()],
      status: 'discarded',
    });
    await insertTutoringRequest(clientB, {
      questionIds: [rows.q3],
      answerIds: [crypto.randomUUID()],
      status: 'imported',
    });

    const read = await readTutoredQuestionIds(clientA, userA.id);

    expect(read.ok && [...read.value.keys()].sort()).toEqual([rows.q1, rows.q2].sort());
    expect(read.ok && read.value.get(rows.q1)).toMatchObject({ requestId: imported });
    expect(read.ok && read.value.get(rows.q1)?.importedAt).toBeInstanceOf(Date);
  });
});

describe('readPackQuestions', () => {
  it('reads the question with its paper, topics and every subtopic of each topic in seed order', async () => {
    const read = await readPackQuestions(clientA, [rows.q1, rows.q2]);
    if (!read.ok) throw new Error('read failed');
    const q1 = read.value.find((question) => question.id === rows.q1);
    const q2 = read.value.find((question) => question.id === rows.q2);

    expect(q1).toMatchObject({
      examBoard: 'Fundação Mariana Resende Costa',
      agency: 'TRT-99',
      year: 2025,
      format: 'multiple_choice',
      answerKey: 'C',
      sourceKey: rows.sourceKey,
      number: 12,
      options: [
        { letter: 'A', text: 'Primeira forma normal' },
        { letter: 'B', text: 'Forma normal de Boyce-Codd' },
        { letter: 'C', text: 'Segunda forma normal' },
        { letter: 'D', text: 'Quarta forma normal' },
      ],
    });
    expect(q1?.topics).toEqual([
      {
        topicId: 'banco_dados',
        topicName: 'Banco de dados e SQL',
        classifiedSubtopic: 'normalização',
        subtopics: [
          'modelo ER',
          'normalização',
          'SQL DDL/DML/DCL',
          'transações',
          'PL/SQL',
          'PostgreSQL',
          'Oracle',
          'NoSQL',
        ],
      },
    ]);
    expect(q2).toMatchObject({
      agency: null,
      year: null,
      position: null,
      sourceKey: null,
      number: null,
      options: null,
      format: 'true_false',
    });
  });
});

describe('readSubtopicIndex', () => {
  it('keys each subtopic by topic and name, so "Java" resolves per topic (D-9)', async () => {
    const read = await readSubtopicIndex(clientA, ['linguagens_poo', 'pdpj_stack']);
    if (!read.ok) throw new Error('read failed');

    expect(read.value.get(subtopicKey('linguagens_poo', 'Java'))).toBe(
      await subtopicId(admin, SEED_SUBTOPICS.javaPoo),
    );
    expect(read.value.get(subtopicKey('pdpj_stack', 'Java'))).toBe(
      await subtopicId(admin, SEED_SUBTOPICS.javaPdpj),
    );
    expect(read.value.get(subtopicKey('linguagens_poo', 'Java'))).not.toBe(
      read.value.get(subtopicKey('pdpj_stack', 'Java')),
    );
  });
});

describe('importErrorTutoring', () => {
  async function requestStatus(requestId: string) {
    const { data, error } = await admin
      .from('ai_requests')
      .select('status, imported_at')
      .eq('id', requestId)
      .single();
    if (error) throw error;
    return data;
  }

  it('writes the cards in the order received and closes the request', async () => {
    const normalization = await subtopicId(admin, SEED_SUBTOPICS.normalization);
    const requestId = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1],
      answerIds: [crypto.randomUUID()],
    });

    const result = await importErrorTutoring(clientA, requestId, [
      { subtopicId: normalization, front: 'Frente 1', back: 'Verso 1', source: 'ai_manual' },
      { subtopicId: normalization, front: 'Frente 2', back: 'Verso 2', source: 'ai_manual' },
    ]);

    expect(result).toEqual({ ok: true, created: 2 });
    const cards = await readCardsOf(admin, userA.id);
    expect(cards.map((card) => card.front)).toEqual(['Frente 1', 'Frente 2']);
    expect(await requestStatus(requestId)).toMatchObject({ status: 'imported' });
  });

  it('CA-16: a failing card writes nothing and keeps the request open; a second import is not_open', async () => {
    const normalization = await subtopicId(admin, SEED_SUBTOPICS.normalization);
    const requestId = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1],
      answerIds: [crypto.randomUUID()],
    });

    const failed = await importErrorTutoring(clientA, requestId, [
      { subtopicId: normalization, front: 'Frente', back: 'Verso', source: 'ai_manual' },
      { subtopicId: crypto.randomUUID(), front: 'Frente', back: 'Verso', source: 'ai_manual' },
    ]);

    expect(failed).toEqual({ ok: false, error: 'write_failed' });
    expect(await readCardsOf(admin, userA.id)).toEqual([]);
    expect(await requestStatus(requestId)).toEqual({
      status: 'awaiting_response',
      imported_at: null,
    });

    expect(await importErrorTutoring(clientA, requestId, [])).toEqual({ ok: true, created: 0 });
    expect(await importErrorTutoring(clientA, requestId, [])).toEqual({
      ok: false,
      error: 'not_open',
    });
  });

  it('does not import another user’s request', async () => {
    const requestId = await insertTutoringRequest(clientA, {
      questionIds: [rows.q1],
      answerIds: [crypto.randomUUID()],
    });

    expect(await importErrorTutoring(clientB, requestId, [])).toEqual({
      ok: false,
      error: 'not_open',
    });
    expect(await requestStatus(requestId)).toMatchObject({ status: 'awaiting_response' });
  });
});
