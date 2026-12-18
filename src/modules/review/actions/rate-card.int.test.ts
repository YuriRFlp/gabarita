import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuestion, deleteQuestion } from '#factories/answers';
import { createCard, readCardsOf, readLogsOf, setQuestionOutdated } from '#factories/cards';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  createAdminClient,
  createUser,
  deleteUser,
  setTargetExamDate,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { addDays, calendarDate, calendarDayStart, finalStretchDays } from '#factories/calendar';
import { readCard } from '../data/review-repository';
import { scheduleReview } from '../domain';
import { rateCard } from './rate-card';
import { INITIAL_RATING_STATE, type RatingState } from './rating-state';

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
let user: TestUser;
let other: TestUser;
let store: CookieStore;
let questionId: string;

beforeAll(async () => {
  user = await createUser(admin);
  other = await createUser(admin);
  store = createCookieStore();
  await signInIntoStore(store, user);
  questionId = await createQuestion(admin, ['banco_dados']);
});

afterAll(async () => {
  await deleteQuestion(admin, questionId);
  await deleteUser(admin, user.id);
  await deleteUser(admin, other.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(store);
  const { error } = await admin.from('cards').delete().in('user_id', [user.id, other.id]);
  if (error) throw error;
  await setQuestionOutdated(admin, questionId, false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function newForm(cardId: string, fields: Record<string, string> = {}): Promise<FormData> {
  const { data, error } = await admin
    .from('cards')
    .select('last_review')
    .eq('id', cardId)
    .maybeSingle();
  if (error) throw error;
  const form = new FormData();
  const values = {
    cardId,
    eventId: crypto.randomUUID(),
    rating: '3',
    expectedLastReview: data?.last_review ? new Date(data.last_review).toISOString() : '',
    ...fields,
  };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

async function submit(form: FormData): Promise<{ redirect: string } | { state: RatingState }> {
  try {
    return { state: await rateCard(INITIAL_RATING_STATE, form) };
  } catch (error) {
    if (error instanceof Redirect) return { redirect: error.destination };
    throw error;
  }
}

const RATED = { redirect: '/review?rated=1' };

describe('CA-19 — rating a due card', () => {
  it('stores the state computed on the server and one log with the event id', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });
    const form = await newForm(cardId);
    const before = new Date();

    expect(await submit(form)).toEqual(RATED);

    const [card] = await readCardsOf(admin, user.id);
    expect(card).toMatchObject({ state: 2, reps: 3 });
    expect(new Date(card!.due).getTime()).toBeGreaterThan(before.getTime());
    const logs = await readLogsOf(admin, user.id);
    expect(logs).toMatchObject([{ id: form.get('eventId'), rating: 3, state: 2 }]);
    expect(new Date(logs[0]!.reviewed_at).getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(card!.last_review).toBe(logs[0]!.reviewed_at);
  });

  it('rates a card never reviewed', async () => {
    const cardId = await createCard(admin, user.id, {
      question_id: questionId,
      state: 0,
      stability: 0,
      difficulty: 0,
      reps: 0,
      scheduled_days: 0,
      last_review: null,
    });

    expect(await submit(await newForm(cardId))).toEqual(RATED);

    expect(await readLogsOf(admin, user.id)).toMatchObject([{ state: 0 }]);
  });
});

describe('CA-20 — the same form sent twice', () => {
  it('writes one log and leaves the card as the first left it', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });
    const form = await newForm(cardId);
    await submit(form);
    const afterFirst = await readCardsOf(admin, user.id);

    expect(await submit(form)).toEqual(RATED);

    expect(await readCardsOf(admin, user.id)).toEqual(afterFirst);
    expect(await readLogsOf(admin, user.id)).toHaveLength(1);
  });
});

describe('CA-21 — the card was rated in another tab', () => {
  it('writes nothing and says so', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });
    const thisTab = await newForm(cardId);
    await submit(await newForm(cardId));
    const afterOther = await readCardsOf(admin, user.id);

    expect(await submit(thisTab)).toEqual({
      state: {
        status: 'error',
        message: 'Este cartão já foi avaliado em outra aba ou aparelho.',
        cardId,
      },
    });
    expect(await readCardsOf(admin, user.id)).toEqual(afterOther);
    expect(await readLogsOf(admin, user.id)).toHaveLength(1);
  });
});

describe('CA-22 — a card that cannot be rated', () => {
  it("answers not found for another user's card and for a missing one", async () => {
    const theirs = await createCard(admin, other.id, { question_id: questionId });
    const before = await readCardsOf(admin, other.id);

    for (const cardId of [theirs, crypto.randomUUID()]) {
      expect(await submit(await newForm(cardId))).toMatchObject({
        state: { message: 'Cartão não encontrado.' },
      });
    }
    expect(await readCardsOf(admin, other.id)).toEqual(before);
    expect(await readLogsOf(admin, other.id)).toEqual([]);
  });

  it('refuses a card whose question became outdated after it was shown', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });
    const form = await newForm(cardId);
    await setQuestionOutdated(admin, questionId, true);

    expect(await submit(form)).toMatchObject({
      state: {
        message:
          'Este cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada.',
      },
    });
    expect(await readLogsOf(admin, user.id)).toEqual([]);
  });
});

describe('CA-18 — a tampered form', () => {
  it('asks to reload and writes nothing', async () => {
    const cardId = await createCard(admin, user.id, { question_id: questionId });

    expect(await submit(await newForm(cardId, { rating: '5' }))).toEqual({
      state: {
        status: 'error',
        message: 'Não foi possível registrar a nota. Recarregue a página.',
      },
    });
    expect(await readLogsOf(admin, user.id)).toEqual([]);
  });
});

describe('SPEC-019 CA-16 — rating before the final stretch', () => {
  const DAY = 86_400_000;

  async function rateMature(examDate: string | null) {
    await setTargetExamDate(admin, user.id, examDate);
    const cardId = await createCard(admin, user.id, {
      question_id: questionId,
      stability: 200,
      scheduled_days: 200,
      reps: 3,
      due: new Date(Date.now() - DAY).toISOString(),
      last_review: new Date(Date.now() - 201 * DAY).toISOString(),
    });
    const before = await readCard(await signInAs(user), user.id, cardId);
    if (!before.ok || !before.value) throw new Error('readCard failed');

    expect(await submit(await newForm(cardId))).toEqual(RATED);

    const [card] = await readCardsOf(admin, user.id);
    const [log] = await readLogsOf(admin, user.id);
    const expected = scheduleReview(cardId, before.value.fsrs, 3, new Date(log!.reviewed_at), {
      desiredRetention: 0.9,
      examDate,
    });
    return { card: card!, log: log!, expected };
  }

  it('writes the due brought into the final stretch, with the FSRS stability', async () => {
    const examDate = addDays(calendarDate(new Date()), 60);
    const { first, last } = finalStretchDays(examDate);

    const { card, log, expected } = await rateMature(examDate);

    const dueDay = calendarDate(new Date(card.due));
    expect(dueDay >= first && dueDay <= last).toBe(true);
    expect(new Date(card.due)).toEqual(calendarDayStart(dueDay));
    expect(new Date(card.due)).toEqual(expected.card.due);
    expect(card).toMatchObject({
      scheduled_days: expected.card.scheduledDays,
      stability: expected.card.stability,
      difficulty: expected.card.difficulty,
      reps: 4,
      state: 2,
    });
    // The log is what ts-fsrs logs; the final pass only changes the card's due and scheduled days.
    expect(log).toMatchObject({
      rating: 3,
      state: expected.log.state,
      stability: expected.log.stability,
      difficulty: expected.log.difficulty,
      scheduled_days: expected.log.scheduledDays,
      elapsed_days: expected.log.elapsedDays,
    });
    expect(new Date(log.due)).toEqual(expected.log.due);
    await setTargetExamDate(admin, user.id, null);
  });

  it('writes the natural FSRS due without a date', async () => {
    const { card, expected } = await rateMature(null);

    expect(new Date(card.due)).toEqual(expected.card.due);
    expect(card.scheduled_days).toBeGreaterThan(60);
  });
});
