import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, setQuestionOutdated } from '#factories/cards';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getReview } from './get-review';

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let client: DbClient;
let questionId: string;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
  questionId = await createQuestion(admin, ['banco_dados']);
  questions.push(questionId);
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deleteUser(admin, user.id);
});

beforeEach(async () => {
  const { error } = await admin.from('cards').delete().eq('user_id', user.id);
  if (error) throw error;
  await setQuestionOutdated(admin, questionId, false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function review(params: Record<string, string> = {}) {
  const result = await getReview(client, user.id, params, new Date());
  if (!result.ok) throw new Error('getReview failed');
  return result.value;
}

describe('getReview', () => {
  it('shows the front of the first card and reveals the back with the next intervals', async () => {
    await createAnswers(admin, user.id, questionId, [{ correct: false, confidence: 'doubt' }]);
    const cardId = await createCard(admin, user.id, { question_id: questionId });

    const front = await review();
    expect(front.current).toMatchObject({
      cardId,
      kind: 'review',
      overdue: true,
      front: { type: 'question', question: { id: questionId, format: 'true_false' } },
      revealed: null,
    });
    expect(JSON.stringify(front.current)).not.toContain('answerKey');

    const back = await review({ card: cardId, reveal: '1' });
    expect(back.current?.revealed?.back).toMatchObject({
      type: 'question',
      answerKey: 'C',
      lastAnswer: { answer: 'E', correct: false, confidence: 'doubt' },
    });
    const rating = back.current!.revealed!.rating;
    expect(rating.cardId).toBe(cardId);
    expect(rating.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(rating.expectedLastReview).getTime()).not.toBeNaN();
    expect(Object.values(rating.intervals)).toHaveLength(4);
  });

  it('does not reveal another card than the one named', async () => {
    await createCard(admin, user.id, {});

    const result = await review({ card: crypto.randomUUID(), reveal: '1' });

    expect(result.current).toMatchObject({
      front: { type: 'concept', front: 'Frente fictícia' },
      revealed: null,
    });
  });

  it('CA-9: hides the card of an outdated question and brings it back with its state', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });
    await setQuestionOutdated(admin, questionId, true);

    expect((await review()).queue).toMatchObject({ items: [], hasCards: false });

    await setQuestionOutdated(admin, questionId, false);
    const back = await review({ card: cardId, reveal: '1' });
    expect(back.queue.items).toEqual([{ cardId, kind: 'review', overdue: true }]);
    const stored = await admin.from('cards').select('stability, reps').eq('id', cardId).single();
    expect(stored.data).toEqual({ stability: 10, reps: 2 });
  });

  it('CA-31 e: opens the queue and only logs when creating pending cards fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fake = createFakeTablesClient({
      results: { 'settings:select': { data: null, error: null } },
      throwOn: ['v_question_card_candidates:select'],
    });
    const result = await getReview(fake.client, user.id, {}, new Date());

    expect(result).toMatchObject({ ok: true, value: { current: null } });
    expect(log).toHaveBeenCalled();
  });

  it('CA-31 d: fails as a whole when the cards cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = createFakeTablesClient({
      throwOn: ['v_question_card_candidates:select', 'cards:select'],
    });

    expect(await getReview(broken.client, user.id, {}, new Date())).toEqual({
      ok: false,
      error: 'load_failed',
    });
  });
});
