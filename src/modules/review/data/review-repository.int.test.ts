import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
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
  readCardContents,
  readCards,
  readExistingReviewLogIds,
  readFsrsSettings,
  readLastAnswers,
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

function reviewLog(cardId: string, id: string = crypto.randomUUID()) {
  const reviewedAt = '2026-12-15T11:00:00Z';
  return {
    id,
    card_id: cardId,
    rating: 3,
    state: 2,
    due: reviewedAt,
    stability: 1,
    difficulty: 1,
    elapsed_days: 0,
    last_elapsed_days: 0,
    scheduled_days: 0,
    reviewed_at: reviewedAt,
  };
}

describe('SPEC-021 — batch readers', () => {
  it("reads the cards among the ids in one map, without another user's card (RLS)", async () => {
    const mine = await createCard(admin, user.id, { question_id: questions[0]! });
    const concept = await createCard(admin, user.id, {});
    const theirs = await createCard(admin, other.id, { question_id: questions[1]! });

    const cards = await readCards(client, user.id, [mine, concept, theirs, crypto.randomUUID()]);

    expect(cards.ok).toBe(true);
    if (!cards.ok) return;
    expect([...cards.value.keys()].sort()).toEqual([mine, concept].sort());
    expect(cards.value.get(mine)).toMatchObject({ id: mine, type: 'question', fsrs: { state: 2 } });
  });

  it('reads more ids than one request carries', async () => {
    const mine = await createCard(admin, user.id, {});
    const ids = [...Array.from({ length: 230 }, () => crypto.randomUUID()), mine];

    const cards = await readCards(client, user.id, ids);

    expect(cards.ok && [...cards.value.keys()]).toEqual([mine]);
  });

  it('answers an empty map for no ids', async () => {
    expect(await readCards(client, user.id, [])).toEqual({ ok: true, value: new Map() });
  });

  it("finds the event ids already written, and not those of another user's card", async () => {
    const mine = await createCard(admin, user.id, {});
    const theirs = await createCard(admin, other.id, {});
    const written = crypto.randomUUID();
    const othersLog = crypto.randomUUID();
    const { error } = await admin
      .from('review_logs')
      .insert([reviewLog(mine, written), reviewLog(theirs, othersLog)]);
    if (error) throw error;

    const existing = await readExistingReviewLogIds(client, [
      written,
      othersLog,
      crypto.randomUUID(),
    ]);

    expect(existing).toEqual({ ok: true, value: new Set([written]) });
  });

  it('reads the front and back of question and concept cards in one map', async () => {
    const questionCard = await createCard(admin, user.id, { question_id: questions[0]! });
    const concept = await createCard(admin, user.id, {});
    const theirs = await createCard(admin, other.id, { question_id: questions[1]! });

    const contents = await readCardContents(client, user.id, [questionCard, concept, theirs]);

    expect(contents.ok).toBe(true);
    if (!contents.ok) return;
    expect(contents.value.size).toBe(2);
    expect(contents.value.get(questionCard)).toMatchObject({
      type: 'question',
      id: questions[0],
      format: 'true_false',
      answerKey: 'C',
    });
    expect(contents.value.get(concept)).toEqual({
      type: 'concept',
      front: 'Frente fictícia',
      back: 'Verso fictício',
    });
  });

  it("reads the latest answer of each question, only the user's", async () => {
    const [first, second] = questions as [string, string];
    await admin.from('answers').delete().in('user_id', [user.id, other.id]);
    await createAnswers(admin, user.id, first, [
      { correct: true, confidence: 'certain', answeredAt: new Date('2026-12-10T10:00:00Z') },
      { correct: false, confidence: 'doubt', answeredAt: new Date('2026-12-12T10:00:00Z') },
    ]);
    await createAnswers(admin, other.id, second, [
      { correct: true, answeredAt: new Date('2026-12-13T10:00:00Z') },
    ]);

    const answers = await readLastAnswers(client, user.id, [first, second]);

    expect(answers).toEqual({
      ok: true,
      value: new Map([
        [
          first,
          {
            answer: 'E',
            correct: false,
            confidence: 'doubt',
            answeredAt: new Date('2026-12-12T10:00:00Z'),
          },
        ],
      ]),
    });
  });
});
