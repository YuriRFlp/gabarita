import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, readCardsOf, readLogsOf, setQuestionOutdated } from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { calendarDate, calendarDayStart } from '#factories/calendar';
import { readCards, readReviewableCards } from '../data/review-repository';
import { scheduleReview, type FsrsCardState, type Rating } from '../domain';
import { pullCardsForFinalStretch } from './pull-cards-for-final-stretch';
import { syncReviewEvents } from './sync-review-events';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let other: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  other = await createUser(admin);
  client = await signInAs(user);
  questions.push(await createQuestion(admin, ['banco_dados']));
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deleteUser(admin, user.id);
  await deleteUser(admin, other.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { error } = await admin.from('cards').delete().in('user_id', [user.id, other.id]);
  if (error) throw error;
  await setQuestionOutdated(admin, questions[0]!, false);
  await admin.from('settings').upsert({
    user_id: user.id,
    desired_retention: 0.9,
    new_cards_per_day: 20,
    target_exam_id: null,
    target_exam_date: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function lastReviewOf(cardId: string): Promise<string | null> {
  const { data, error } = await admin.from('cards').select('last_review').eq('id', cardId).single();
  if (error) throw error;
  return data.last_review === null ? null : new Date(data.last_review).toISOString();
}

async function offlineEvent(cardId: string, reviewedAt: Date, rating: Rating = 3) {
  return {
    id: crypto.randomUUID(),
    cardId,
    rating,
    reviewedAt: reviewedAt.toISOString(),
    expectedLastReview: await lastReviewOf(cardId),
  };
}

/** A client whose `property` is replaced; every other method keeps the real client as `this`. */
function withOverride(property: 'rpc' | 'from', replacement: unknown): DbClient {
  return new Proxy(client, {
    get(target, name) {
      if (name === property) return replacement;
      const value: unknown = Reflect.get(target, name, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

describe('SPEC-021 CA-9 — three cards rated offline', () => {
  it('writes one log per event with its id and the state the screen showed', async () => {
    const ids = [
      await createCard(admin, user.id, { question_id: questions[0]! }),
      await createCard(admin, user.id, {}),
      await createCard(admin, user.id, {
        state: 0,
        stability: 0,
        difficulty: 0,
        reps: 0,
        scheduled_days: 0,
        last_review: null,
      }),
    ];
    const events = [
      await offlineEvent(ids[0]!, minutesAgo(30), 3),
      await offlineEvent(ids[1]!, minutesAgo(20), 1),
      await offlineEvent(ids[2]!, minutesAgo(10), 4),
    ];
    const before = await readCards(client, user.id, ids);
    if (!before.ok) throw new Error('readCards failed');

    const result = await syncReviewEvents(client, user.id, { events }, new Date());

    expect(result).toEqual({
      ok: true,
      value: { results: events.map((event) => ({ id: event.id, status: 'applied' })) },
    });
    const logs = await readLogsOf(admin, user.id);
    expect(logs.map((log) => log.id).sort()).toEqual(events.map((event) => event.id).sort());
    const rows = await readCardsOf(admin, user.id);
    for (const event of events) {
      const screen = scheduleReview(
        event.cardId,
        before.value.get(event.cardId)!.fsrs,
        event.rating,
        new Date(event.reviewedAt),
        { desiredRetention: 0.9, examDate: null },
      );
      const row = rows.find((card) => card.id === event.cardId)!;
      expect({
        due: new Date(row.due),
        stability: row.stability,
        difficulty: row.difficulty,
        reps: row.reps,
        lapses: row.lapses,
        state: row.state,
        lastReview: row.last_review && new Date(row.last_review),
      }).toEqual({
        due: screen.card.due,
        stability: screen.card.stability,
        difficulty: screen.card.difficulty,
        reps: screen.card.reps,
        lapses: screen.card.lapses,
        state: screen.card.state,
        lastReview: screen.card.lastReview,
      });
    }
  });

  it('applies two offline events of the same card chained in reviewedAt order', async () => {
    const cardId = await createCard(admin, user.id, {});
    const first = await offlineEvent(cardId, minutesAgo(30));
    const second = {
      id: crypto.randomUUID(),
      cardId,
      rating: 3,
      reviewedAt: minutesAgo(10).toISOString(),
      expectedLastReview: first.reviewedAt,
    };

    const result = await syncReviewEvents(client, user.id, { events: [second, first] }, new Date());

    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          { id: second.id, status: 'applied' },
          { id: first.id, status: 'applied' },
        ],
      },
    });
    expect(await lastReviewOf(cardId)).toBe(second.reviewedAt);
    expect(await readLogsOf(admin, user.id)).toHaveLength(2);
  });
});

describe('SPEC-021 CA-10 — resending and racing', () => {
  it('answers already_applied for the same batch without new rows or changes', async () => {
    const ids = [await createCard(admin, user.id, {}), await createCard(admin, user.id, {})];
    const events = [
      await offlineEvent(ids[0]!, minutesAgo(5)),
      await offlineEvent(ids[1]!, minutesAgo(4)),
    ];
    await syncReviewEvents(client, user.id, { events }, new Date());
    const cardsAfterFirst = await readCardsOf(admin, user.id);

    const again = await syncReviewEvents(client, user.id, { events }, new Date());

    expect(again).toEqual({
      ok: true,
      value: { results: events.map((event) => ({ id: event.id, status: 'already_applied' })) },
    });
    expect(await readCardsOf(admin, user.id)).toEqual(cardsAfterFirst);
    expect(await readLogsOf(admin, user.id)).toHaveLength(2);
  });

  it('answers stale when another tab rates the card between the read and the write', async () => {
    const cardId = await createCard(admin, user.id, {});
    const event = await offlineEvent(cardId, minutesAgo(5));
    const otherTab = minutesAgo(1).toISOString();
    const racing = withOverride('rpc', async (...args: Parameters<DbClient['rpc']>) => {
      const { error } = await admin
        .from('cards')
        .update({ last_review: otherTab })
        .eq('id', cardId);
      if (error) throw error;
      return client.rpc(...args);
    });

    const result = await syncReviewEvents(racing, user.id, { events: [event] }, new Date());

    expect(result).toEqual({ ok: true, value: { results: [{ id: event.id, status: 'stale' }] } });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
    expect(await lastReviewOf(cardId)).toBe(otherTab);
  });

  it('answers stale for a card rated elsewhere after the snapshot, and for the rest of its chain', async () => {
    const cardId = await createCard(admin, user.id, {});
    const base = await lastReviewOf(cardId);
    await admin
      .from('cards')
      .update({ last_review: minutesAgo(60).toISOString() })
      .eq('id', cardId);
    const events = [
      {
        id: crypto.randomUUID(),
        cardId,
        rating: 3,
        reviewedAt: minutesAgo(30).toISOString(),
        expectedLastReview: base,
      },
      {
        id: crypto.randomUUID(),
        cardId,
        rating: 3,
        reviewedAt: minutesAgo(10).toISOString(),
        expectedLastReview: minutesAgo(30).toISOString(),
      },
    ];

    const result = await syncReviewEvents(client, user.id, { events }, new Date());

    expect(result.ok && result.value.results.map((entry) => entry.status)).toEqual([
      'stale',
      'stale',
    ]);
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });
});

describe('SPEC-021 — statuses decided on the server', () => {
  it("answers not_found for another user's card and writes nothing on it (RLS)", async () => {
    const theirs = await createCard(admin, other.id, {});
    const event = await offlineEvent(theirs, minutesAgo(5));
    const before = await readCardsOf(admin, other.id);

    const result = await syncReviewEvents(client, user.id, { events: [event] }, new Date());

    expect(result).toEqual({
      ok: true,
      value: { results: [{ id: event.id, status: 'not_found' }] },
    });
    expect(await readCardsOf(admin, other.id)).toEqual(before);
    expect(await readLogsOf(admin, other.id)).toHaveLength(0);
  });

  it('answers removed for the card of a question marked outdated after the snapshot', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questions[0]! });
    const event = await offlineEvent(cardId, minutesAgo(5));
    await setQuestionOutdated(admin, questions[0]!, true);

    const result = await syncReviewEvents(client, user.id, { events: [event] }, new Date());

    expect(result).toEqual({ ok: true, value: { results: [{ id: event.id, status: 'removed' }] } });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });

  it('answers rejected for a device clock more than 5 minutes ahead', async () => {
    const cardId = await createCard(admin, user.id, {});
    const event = await offlineEvent(cardId, new Date(Date.now() + 10 * 60_000));

    const result = await syncReviewEvents(client, user.id, { events: [event] }, new Date());

    expect(result).toEqual({
      ok: true,
      value: { results: [{ id: event.id, status: 'rejected' }] },
    });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });
});

describe('SPEC-021 CA-11 — invalid batch and failures', () => {
  it('answers invalid and writes nothing for a batch with a repeated id', async () => {
    const cardId = await createCard(admin, user.id, {});
    const event = await offlineEvent(cardId, minutesAgo(5));

    const result = await syncReviewEvents(client, user.id, { events: [event, event] }, new Date());

    expect(result).toEqual({ ok: false, error: 'invalid' });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });

  it('answers unavailable when the database cannot be read, and writes nothing', async () => {
    const cardId = await createCard(admin, user.id, {});
    const event = await offlineEvent(cardId, minutesAgo(5));
    const broken = withOverride('from', () => {
      throw new Error('connection refused');
    });

    const result = await syncReviewEvents(broken, user.id, { events: [event] }, new Date());

    expect(result).toEqual({ ok: false, error: 'unavailable' });
    expect(await readLogsOf(admin, user.id)).toHaveLength(0);
  });
});

describe('SPEC-019 — the exam date in the sync', () => {
  const EXAM = '2027-03-10';
  const WITH_EXAM = { desiredRetention: 0.9, examDate: EXAM };
  const MATURE = {
    stability: 120,
    scheduled_days: 120,
    reps: 3,
    due: '2027-02-09T03:00:00.000Z',
    last_review: '2026-10-12T12:00:00.000Z',
  };

  async function setExamDate() {
    const { error } = await admin
      .from('settings')
      .update({ target_exam_id: 'trt2', target_exam_date: EXAM })
      .eq('user_id', user.id);
    if (error) throw error;
  }

  async function baseOf(cardId: string): Promise<FsrsCardState> {
    const cards = await readCards(client, user.id, [cardId]);
    if (!cards.ok) throw new Error('readCards failed');
    return cards.value.get(cardId)!.fsrs;
  }

  async function storedDue(cardId: string): Promise<Date> {
    const { data, error } = await admin.from('cards').select('due').eq('id', cardId).single();
    if (error) throw error;
    return new Date(data.due);
  }

  function expectFinalStretchDay(due: Date) {
    const day = calendarDate(due);
    expect(day >= '2027-02-10' && day <= '2027-03-09').toBe(true);
    expect(due).toEqual(calendarDayStart(day));
  }

  describe('CA-20 — the date changed after the snapshot', () => {
    it('applies the event computed without a date and writes the due of the current date', async () => {
      const cardId = await createCard(admin, user.id, MATURE);
      const base = await baseOf(cardId);
      const reviewedAt = new Date('2027-02-09T12:00:00Z');
      const event = await offlineEvent(cardId, reviewedAt);
      await setExamDate();

      const result = await syncReviewEvents(
        client,
        user.id,
        { events: [event] },
        new Date('2027-02-09T13:00:00Z'),
      );

      expect(result).toEqual({
        ok: true,
        value: { results: [{ id: event.id, status: 'applied' }] },
      });
      const due = await storedDue(cardId);
      expect(due).toEqual(scheduleReview(cardId, base, 3, reviewedAt, WITH_EXAM).card.due);
      expectFinalStretchDay(due);
      const natural = scheduleReview(cardId, base, 3, reviewedAt, {
        desiredRetention: 0.9,
        examDate: null,
      });
      expect(calendarDate(natural.card.due) > '2027-03-09').toBe(true);
    });

    it('decides by the day of the review, not by the day it is sent', async () => {
      const cardId = await createCard(admin, user.id, MATURE);
      const base = await baseOf(cardId);
      const reviewedAt = new Date('2027-02-09T12:00:00Z');
      const event = await offlineEvent(cardId, reviewedAt);
      await setExamDate();

      await syncReviewEvents(
        client,
        user.id,
        { events: [event] },
        new Date('2027-03-05T12:00:00Z'),
      );

      // The day may already be past on sending: the card then shows as overdue (§ 7).
      const due = await storedDue(cardId);
      expect(due).toEqual(scheduleReview(cardId, base, 3, reviewedAt, WITH_EXAM).card.due);
      expectFinalStretchDay(due);
    });
  });

  describe('CA-21 — order, resending and a pull in between', () => {
    it('chains two events of the same card on the pulled due, and resending changes nothing', async () => {
      await setExamDate();
      const cardId = await createCard(admin, user.id, MATURE);
      const base = await baseOf(cardId);
      const t1 = new Date('2027-01-10T12:00:00Z');
      const t2 = new Date('2027-01-20T12:00:00Z');
      const first = await offlineEvent(cardId, t1);
      const second = {
        id: crypto.randomUUID(),
        cardId,
        rating: 3 as Rating,
        reviewedAt: t2.toISOString(),
        expectedLastReview: t1.toISOString(),
      };
      const now = new Date('2027-01-20T13:00:00Z');

      const result = await syncReviewEvents(client, user.id, { events: [first, second] }, now);

      expect(result.ok && result.value.results.map((entry) => entry.status)).toEqual([
        'applied',
        'applied',
      ]);
      const afterFirst = scheduleReview(cardId, base, 3, t1, WITH_EXAM).card;
      const afterSecond = scheduleReview(cardId, afterFirst, 3, t2, WITH_EXAM).card;
      expectFinalStretchDay(afterFirst.due);
      expect(await storedDue(cardId)).toEqual(afterSecond.due);
      const cardsAfter = await readCardsOf(admin, user.id);

      const again = await syncReviewEvents(client, user.id, { events: [first, second] }, now);

      expect(again.ok && again.value.results.map((entry) => entry.status)).toEqual([
        'already_applied',
        'already_applied',
      ]);
      expect(await readCardsOf(admin, user.id)).toEqual(cardsAfter);
      expect(await readLogsOf(admin, user.id)).toHaveLength(2);
    });

    it('applies an event computed before a pull that only changed the due (not stale)', async () => {
      await setExamDate();
      const cardId = await createCard(admin, user.id, {
        ...MATURE,
        stability: 200,
        scheduled_days: 200,
        due: '2027-06-01T03:00:00.000Z',
        last_review: '2026-10-01T12:00:00.000Z',
      });
      const event = await offlineEvent(cardId, new Date('2027-01-06T12:00:00Z'));
      const cards = await readReviewableCards(client, user.id);
      if (!cards.ok) throw new Error('readReviewableCards failed');
      await pullCardsForFinalStretch(client, cards.value, EXAM, new Date('2027-01-05T12:00:00Z'));
      expect(calendarDate(await storedDue(cardId)) <= '2027-03-09').toBe(true);

      const result = await syncReviewEvents(
        client,
        user.id,
        { events: [event] },
        new Date('2027-01-06T13:00:00Z'),
      );

      expect(result).toEqual({
        ok: true,
        value: { results: [{ id: event.id, status: 'applied' }] },
      });
    });
  });
});
