import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerQuestion, getPractice, INITIAL_FORM_STATE } from '@/modules/questions';
import type { DbClient } from '@/shared/supabase';
import { createQuestion, deleteQuestion } from '#factories/answers';
import { createPaper, deletePaper, readCardsOf } from '#factories/cards';
import { copyCookieStore, createCookieStore, type CookieStore } from '#factories/cookies';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  signInIntoStore,
  type TestUser,
} from '#factories/users';
import { getReview } from './get-review';

const context = vi.hoisted(() => ({
  store: undefined as CookieStore | undefined,
  failCardInsert: false,
}));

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
// The real client, except that writing a card fails on demand (CA-4).
vi.mock('@/shared/supabase', async (original) => {
  const actual = await original<typeof import('@/shared/supabase')>();
  return {
    ...actual,
    createSupabaseServerClient: async () => {
      const client = await actual.createSupabaseServerClient();
      if (!context.failCardInsert) return client;
      return new Proxy(client, {
        get(target, property) {
          if (property !== 'from') return Reflect.get(target, property, target);
          return (table: 'cards') =>
            table === 'cards'
              ? { upsert: async () => ({ error: { message: 'connection reset' } }) }
              : target.from(table);
        },
      });
    },
  };
});

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let store: CookieStore;
let client: DbClient;
let paperId: string;

beforeAll(async () => {
  user = await createUser(admin);
  store = createCookieStore();
  await signInIntoStore(store, user);
  client = await signInAs(user);
  paperId = await createPaper(admin, 'preliminary');
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deletePaper(admin, paperId);
  await deleteUser(admin, user.id);
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  context.store = copyCookieStore(store);
  context.failCardInsert = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function question(changes: { paper_id?: string } = {}): Promise<string> {
  const id = await createQuestion(admin, ['banco_dados']);
  questions.push(id);
  if (changes.paper_id) {
    const { error } = await admin.from('questions').update(changes).eq('id', id);
    if (error) throw error;
  }
  return id;
}

/** Answers a true/false question whose key is "C"; returns the address of the correction. */
async function answer(
  questionId: string,
  value: 'C' | 'E',
  confidence: 'guess' | 'doubt' | 'certain',
): Promise<string> {
  const form = new FormData();
  const fields = {
    questionId,
    intent: 'answer',
    answer: value,
    confidence,
    shownAt: new Date().toISOString(),
    topic: 'banco_dados',
  };
  for (const [name, field] of Object.entries(fields)) form.set(name, field);
  try {
    const state = await answerQuestion(INITIAL_FORM_STATE, form);
    throw new Error(`Not redirected: ${JSON.stringify(state)}`);
  } catch (error) {
    if (error instanceof Redirect) return error.destination;
    throw error;
  }
}

async function cardStatusAt(destination: string) {
  const params = Object.fromEntries(new URL(destination, 'http://local').searchParams);
  const result = await getPractice(client, user.id, params, new Date());
  if (!result.ok || result.value.kind !== 'practice') throw new Error('practice failed');
  return result.value.feedback?.cardStatus;
}

async function cardsOf(questionId: string) {
  return (await readCardsOf(admin, user.id)).filter((card) => card.question_id === questionId);
}

describe('CA-3, CA-8 — the card of a practice answer', () => {
  it('creates one new card on a mistake and no second one afterwards', async () => {
    const id = await question();

    const first = await answer(id, 'E', 'certain');
    expect(await cardsOf(id)).toMatchObject([
      { type: 'question', source: 'user', state: 0, reps: 0, user_id: user.id },
    ]);
    expect(await cardStatusAt(first)).toBe('created');

    const second = await answer(id, 'E', 'certain');
    expect(await cardStatusAt(second)).toBe('existing');
    const third = await answer(id, 'C', 'doubt');
    expect(await cardStatusAt(third)).toBe('existing');
    expect(await cardsOf(id)).toHaveLength(1);
  });

  it('creates no card and no notice for a firm correct answer', async () => {
    const id = await question();

    const destination = await answer(id, 'C', 'certain');

    expect(await cardsOf(id)).toEqual([]);
    expect(await cardStatusAt(destination)).toBeNull();
  });

  it('CA-5: creates no card while the answer key is preliminary and says so', async () => {
    const id = await question({ paper_id: paperId });

    const destination = await answer(id, 'E', 'certain');

    expect(await cardsOf(id)).toEqual([]);
    expect(await cardStatusAt(destination)).toBe('awaiting_final_key');
  });
});

describe('CA-4 — the card cannot be written', () => {
  it('keeps the answer and the correction, logs it and creates the card on /review', async () => {
    const id = await question();
    context.failCardInsert = true;

    const destination = await answer(id, 'E', 'certain');

    const answers = await admin.from('answers').select('id').eq('question_id', id);
    expect(answers.data).toHaveLength(1);
    expect(destination).toContain(`answer=${answers.data![0]!.id}`);
    expect(await cardsOf(id)).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      'insertQuestionCards: write failed',
      expect.anything(),
    );
    expect(await cardStatusAt(destination)).toBeNull();

    await getReview(client, user.id, {}, new Date());

    expect(await cardsOf(id)).toHaveLength(1);
  });
});
