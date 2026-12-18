import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, readCardsOf, readLogsOf, setQuestionOutdated } from '#factories/cards';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import {
  createAdminClient,
  createUser,
  deleteUser,
  setTargetExamDate,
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
  await setTargetExamDate(admin, user.id, null);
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

describe('SPEC-019 CA-14 — pulling cards into the final stretch on opening /review', () => {
  const NOW = new Date('2027-03-06T15:00:00Z');
  const MATURE = {
    state: 2,
    stability: 200,
    scheduled_days: 200,
    reps: 3,
    due: '2027-06-01T03:00:00.000Z',
    last_review: '2026-10-01T12:00:00.000Z',
  };

  /** The real client, counting set_card_dues calls; `fail` answers them with an error instead. */
  function watchedClient(fail = false) {
    const calls: string[] = [];
    const watched = new Proxy(client, {
      get(target, name) {
        if (name === 'rpc') {
          return (fn: string, ...rest: unknown[]) => {
            calls.push(fn);
            if (fail && fn === 'set_card_dues') {
              return Promise.resolve({ data: null, error: { message: 'boom' } });
            }
            return (target.rpc as (...args: unknown[]) => unknown).call(target, fn, ...rest);
          };
        }
        const value: unknown = Reflect.get(target, name, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    return { client: watched, dueCalls: () => calls.filter((fn) => fn === 'set_card_dues') };
  }

  async function open(on: DbClient) {
    const result = await getReview(on, user.id, {}, NOW);
    if (!result.ok) throw new Error('getReview failed');
    return result.value;
  }

  it('writes the planned dues, adds no log and builds the queue on them; opening again writes nothing', async () => {
    await setTargetExamDate(admin, user.id, '2027-03-10');
    const ids = [
      await createCard(admin, user.id, MATURE),
      await createCard(admin, user.id, MATURE),
    ];
    const watched = watchedClient();

    const first = await open(watched.client);

    // The answers of the first test become a new card on opening; only the mature ones matter here.
    const rows = (await readCardsOf(admin, user.id)).filter((row) => ids.includes(row.id));
    const days = rows.map((row) => row.due).sort();
    expect(days.map((due) => new Date(due).toISOString())).toEqual([
      '2027-03-07T03:00:00.000Z',
      '2027-03-08T03:00:00.000Z',
    ]);
    expect(rows.map((row) => row.id).sort()).toEqual([...ids].sort());
    expect(await readLogsOf(admin, user.id)).toEqual([]);
    expect(first.queue.next).toEqual({ kind: 'day', date: '2027-03-07' });
    expect(watched.dueCalls()).toHaveLength(1);

    await open(watched.client);

    expect(watched.dueCalls()).toHaveLength(1);
  });

  it('leaves the cards alone without an exam date', async () => {
    await createCard(admin, user.id, MATURE);
    const watched = watchedClient();

    const value = await open(watched.client);

    expect(watched.dueCalls()).toEqual([]);
    expect(value.queue.next).toEqual({ kind: 'day', date: '2027-06-01' });
  });

  it('opens the queue with the dues as read and logs when the pull fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setTargetExamDate(admin, user.id, '2027-03-10');
    await createCard(admin, user.id, MATURE);
    const watched = watchedClient(true);

    const value = await open(watched.client);

    expect(value.queue).toMatchObject({
      hasCards: true,
      next: { kind: 'day', date: '2027-06-01' },
    });
    const rows = await readCardsOf(admin, user.id);
    expect(rows.filter((row) => row.state === 2).map((row) => new Date(row.due))).toEqual([
      new Date(MATURE.due),
    ]);
    expect(log).toHaveBeenCalledWith('setCardDues: write failed', expect.anything());
  });
});
