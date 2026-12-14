import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import {
  createPaper,
  deletePaper,
  readCardsOf,
  setPaperStatus,
  setQuestionOutdated,
} from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getReview } from './get-review';
import { syncPendingCards } from './sync-pending-cards';

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let client: DbClient;
let preliminaryPaper: string;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
  preliminaryPaper = await createPaper(admin, 'preliminary');
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deletePaper(admin, preliminaryPaper);
  await deleteUser(admin, user.id);
});

async function question(): Promise<string> {
  const id = await createQuestion(admin, ['banco_dados']);
  questions.push(id);
  return id;
}

async function cardQuestions(): Promise<Array<string | null>> {
  return (await readCardsOf(admin, user.id)).map((card) => card.question_id);
}

const day = (number: number) => new Date(Date.UTC(2026, 10, number, 12));

describe('CA-6, CA-7 — cards of the answers already stored', () => {
  it('creates exactly the missing cards, once, in the order of the mistakes', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 9; index += 1) ids.push(await question());
    const [wrong1, wrong2, wrong3, guess, doubt, certain1, certain2, outdated, preliminary] =
      ids as [string, string, string, string, string, string, string, string, string];
    const moved = await admin
      .from('questions')
      .update({ paper_id: preliminaryPaper })
      .eq('id', preliminary);
    if (moved.error) throw moved.error;
    await setQuestionOutdated(admin, outdated, true);

    const answer = (
      id: string,
      number: number,
      correct: boolean,
      confidence: 'guess' | 'doubt' | 'certain',
    ) => createAnswers(admin, user.id, id, [{ correct, confidence, answeredAt: day(number) }]);
    await answer(wrong1, 3, false, 'certain');
    await answer(wrong2, 1, false, 'doubt');
    await answer(wrong3, 5, false, 'guess');
    await answer(guess, 2, true, 'guess');
    await answer(doubt, 4, true, 'doubt');
    await answer(certain1, 6, true, 'certain');
    await answer(certain2, 7, true, 'certain');
    await answer(outdated, 8, false, 'certain');
    await answer(preliminary, 9, false, 'certain');

    expect(await syncPendingCards(client, user.id, new Date())).toEqual({ ok: true });

    expect(await cardQuestions()).toEqual([wrong2, guess, wrong1, doubt, wrong3]);
    expect(await readCardsOf(admin, user.id)).toMatchObject(
      Array.from({ length: 5 }, () => ({
        type: 'question',
        source: 'user',
        state: 0,
        reps: 0,
        user_id: user.id,
      })),
    );

    await syncPendingCards(client, user.id, new Date());
    expect(await cardQuestions()).toHaveLength(5);

    await setQuestionOutdated(admin, outdated, false);
    await syncPendingCards(client, user.id, new Date());
    expect(await cardQuestions()).toContain(outdated);
    expect(await cardQuestions()).toHaveLength(6);

    await setPaperStatus(admin, preliminaryPaper, 'final');
    const review = await getReview(client, user.id, {}, new Date());

    expect(await cardQuestions()).toContain(preliminary);
    expect(review.ok && review.value.queue.counts.new).toBe(7);
    expect(review.ok && review.value.queue.items.map((item) => item.kind)).toEqual(
      Array.from({ length: 7 }, () => 'new'),
    );
  });
});
