import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, readCardsOf } from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import {
  insertQuestionCards,
  readFsrsSettings,
  readReviewableCards,
  readTodayNewLogs,
} from './review-repository';

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let other: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  other = await createUser(admin);
  client = await signInAs(user);
  for (let index = 0; index < 2; index += 1) {
    questions.push(await createQuestion(admin, ['banco_dados']));
  }
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deleteUser(admin, user.id);
  await deleteUser(admin, other.id);
});

beforeEach(async () => {
  const { error } = await admin.from('cards').delete().in('user_id', [user.id, other.id]);
  if (error) throw error;
});

const NOW = new Date('2026-12-15T12:00:00Z');

describe('insertQuestionCards — the PostgREST upsert (CA-26)', () => {
  it('skips the question that already has a card and keeps the given order', async () => {
    const [first, second] = questions as [string, string];
    const cards = [second, first].map((questionId) => ({
      questionId,
      source: 'user' as const,
    }));

    expect(await insertQuestionCards(client, user.id, cards, NOW)).toMatchObject({ ok: true });
    expect(await insertQuestionCards(client, user.id, cards, new Date())).toMatchObject({
      ok: true,
    });

    const rows = await readCardsOf(admin, user.id);
    expect(rows.map((row) => row.question_id)).toEqual([second, first]);
    expect(rows.map((row) => new Date(row.created_at))).toEqual([NOW, new Date(NOW.getTime() + 1)]);
  });
});

describe('review readers', () => {
  it('reads only the cards of the user, with the facts of the question', async () => {
    await createCard(admin, user.id, { question_id: questions[0]! });
    await createCard(admin, other.id, { question_id: questions[1]! });

    const cards = await readReviewableCards(client, user.id);

    expect(cards).toMatchObject({
      ok: true,
      value: [{ questionId: questions[0], question: { annulled: false, outdated: false } }],
    });
    expect(cards.ok && cards.value).toHaveLength(1);
  });

  it('reads only the logs of new cards since the instant given', async () => {
    const card = await createCard(admin, user.id, { question_id: questions[0]! });
    const log = (state: number, reviewedAt: string) => ({
      card_id: card,
      rating: 3,
      state,
      due: reviewedAt,
      stability: 1,
      difficulty: 1,
      elapsed_days: 0,
      last_elapsed_days: 0,
      scheduled_days: 0,
      reviewed_at: reviewedAt,
    });
    const { error } = await admin
      .from('review_logs')
      .insert([
        log(0, '2026-12-15T02:59:00Z'),
        log(0, '2026-12-15T03:00:00Z'),
        log(2, '2026-12-15T11:00:00Z'),
      ]);
    if (error) throw error;

    const logs = await readTodayNewLogs(client, user.id, new Date('2026-12-15T03:00:00Z'));

    expect(logs).toEqual({
      ok: true,
      value: [{ state: 0, reviewedAt: new Date('2026-12-15T03:00:00Z') }],
    });
  });

  it('answers the column defaults for a user without a settings row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await admin.from('settings').delete().eq('user_id', user.id);

    expect(await readFsrsSettings(client, user.id)).toEqual({
      ok: true,
      value: { desiredRetention: 0.9, newCardsPerDay: 20 },
    });

    await admin
      .from('settings')
      .upsert({ user_id: user.id, desired_retention: 0.8, new_cards_per_day: 3 });
    expect(await readFsrsSettings(client, user.id)).toEqual({
      ok: true,
      value: { desiredRetention: 0.8, newCardsPerDay: 3 },
    });
    vi.restoreAllMocks();
  });
});
