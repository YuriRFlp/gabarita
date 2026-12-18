import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, setQuestionOutdated } from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  setTargetExamDate,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getOfflineSnapshot } from './get-offline-snapshot';
import { offlineSnapshotSchema } from './offline-snapshot-schema';

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let other: TestUser;
let client: DbClient;

const NOW = new Date('2026-12-15T12:00:00Z');
const DAY = 86_400_000;

beforeAll(async () => {
  user = await createUser(admin);
  other = await createUser(admin);
  client = await signInAs(user);
  for (let index = 0; index < 3; index += 1) {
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
  for (const id of questions) await setQuestionOutdated(admin, id, false);
});

async function snapshot() {
  const result = await getOfflineSnapshot(client, user.id, NOW);
  if (!result.ok) throw new Error('getOfflineSnapshot failed');
  return result.value;
}

describe('SPEC-021 — getOfflineSnapshot', () => {
  it('brings the cards due by tomorrow with front, back and last answer, and nothing else', async () => {
    const [first, outdated, foreign] = questions as [string, string, string];
    await createAnswers(admin, user.id, first, [
      { correct: false, confidence: 'doubt', answeredAt: new Date('2026-12-10T10:00:00Z') },
    ]);
    const due = await createCard(admin, user.id, {
      question_id: first,
      due: new Date(NOW.getTime() - DAY).toISOString(),
      last_review: new Date(NOW.getTime() - 11 * DAY).toISOString(),
    });
    const concept = await createCard(admin, user.id, {
      due: '2026-12-17T02:59:59Z',
      last_review: new Date(NOW.getTime() - 11 * DAY).toISOString(),
    });
    await createCard(admin, user.id, {
      due: '2026-12-17T03:00:00Z',
      last_review: new Date(NOW.getTime() - 11 * DAY).toISOString(),
    });
    await createCard(admin, user.id, { question_id: outdated });
    await setQuestionOutdated(admin, outdated, true);
    await createCard(admin, other.id, { question_id: foreign });

    const value = await snapshot();

    expect(value).toMatchObject({
      version: 2,
      userId: user.id,
      generatedAt: NOW.toISOString(),
      settings: { newCardsPerDay: expect.any(Number) },
    });
    expect(value.cards.map((entry) => entry.card.id)).toEqual([due, concept]);
    expect(value.cards[0]).toMatchObject({
      card: { id: due, type: 'question', questionId: first, fsrs: { state: 2 } },
      front: { type: 'question', question: { id: first, format: 'true_false' } },
      back: {
        type: 'question',
        answerKey: 'C',
        lastAnswer: { answer: 'E', correct: false, confidence: 'doubt' },
      },
    });
    expect(value.cards[1]).toMatchObject({
      front: { type: 'concept', front: 'Frente fictícia' },
      back: { type: 'concept', text: 'Verso fictício' },
    });
  });

  it('brings the new-card logs of today and leaves out those of yesterday', async () => {
    const card = await createCard(admin, user.id, {});
    const log = (reviewedAt: string) => ({
      card_id: card,
      rating: 1,
      state: 0,
      due: reviewedAt,
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      last_elapsed_days: 0,
      scheduled_days: 0,
      reviewed_at: reviewedAt,
    });
    const { error } = await admin
      .from('review_logs')
      .insert([log('2026-12-15T02:50:00Z'), log('2026-12-15T09:00:00Z')]);
    if (error) throw error;

    expect((await snapshot()).todayNewLogs).toEqual([{ reviewedAt: '2026-12-15T09:00:00.000Z' }]);
  });

  it('is read back by the schema the device uses, over JSON', async () => {
    await createCard(admin, user.id, { question_id: questions[0]! });

    const value = await snapshot();

    expect(offlineSnapshotSchema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value);
  });

  it('SPEC-019 CA-18: carries the exam date, or null without one', async () => {
    await setTargetExamDate(admin, user.id, null);
    expect((await snapshot()).settings.examDate).toBeNull();

    await setTargetExamDate(admin, user.id, '2027-03-10');
    const value = await snapshot();

    expect(value).toMatchObject({ version: 2, settings: { examDate: '2027-03-10' } });
    expect(offlineSnapshotSchema.parse(JSON.parse(JSON.stringify(value))).settings.examDate).toBe(
      '2027-03-10',
    );
    await setTargetExamDate(admin, user.id, null);
  });

  it('answers an empty list for a user without cards', async () => {
    expect((await snapshot()).cards).toEqual([]);
  });
});
