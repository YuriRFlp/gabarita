import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createCard, readCardsOf, readLogsOf } from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { readReviewableCards } from '../data/review-repository';
import { pullCardsForFinalStretch } from './pull-cards-for-final-stretch';

const admin = createAdminClient();
const EXAM = '2027-03-10';
const NOW = new Date('2027-03-06T15:00:00Z');
const MATURE = {
  state: 2,
  stability: 200,
  scheduled_days: 200,
  reps: 3,
  due: '2027-06-01T03:00:00.000Z',
  last_review: '2026-10-01T12:00:00.000Z',
};
let user: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
});

afterAll(async () => {
  await deleteUser(admin, user.id);
});

beforeEach(async () => {
  const { error } = await admin.from('cards').delete().eq('user_id', user.id);
  if (error) throw error;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function readMine() {
  const cards = await readReviewableCards(client, user.id);
  if (!cards.ok) throw new Error('readReviewableCards failed');
  return cards.value;
}

describe('SPEC-019 CA-15 — a rating in another tab wins over the pull', () => {
  it('skips the rated card, keeps its rating and writes the other moves', async () => {
    const raced = await createCard(admin, user.id, MATURE);
    const calm = await createCard(admin, user.id, MATURE);
    const read = await readMine();
    const rating = {
      due: '2027-03-08T03:00:00.000Z',
      last_review: '2027-03-06T14:00:00.000Z',
      reps: 4,
    };
    const { error } = await admin.from('cards').update(rating).eq('id', raced);
    if (error) throw error;

    const result = await pullCardsForFinalStretch(client, read, EXAM, NOW);

    const rows = await readCardsOf(admin, user.id);
    const racedRow = rows.find((row) => row.id === raced)!;
    expect(racedRow).toMatchObject({ reps: 4 });
    expect(new Date(racedRow.due)).toEqual(new Date(rating.due));
    expect(new Date(racedRow.last_review!)).toEqual(new Date(rating.last_review));
    const calmRow = rows.find((row) => row.id === calm)!;
    const calmDue = result.find((card) => card.id === calm)!.fsrs.due;
    expect(new Date(calmRow.due)).toEqual(calmDue);
    expect(calmDue.getTime()).toBeLessThan(new Date(MATURE.due).getTime());
    // The skipped card is returned as read: the queue never shows a due the database does not hold.
    expect(result.find((card) => card.id === raced)!.fsrs.due).toEqual(new Date(MATURE.due));
    expect(await readLogsOf(admin, user.id)).toEqual([]);
  });

  it('returns the cards as given when there is nothing to pull', async () => {
    await createCard(admin, user.id, MATURE);
    const read = await readMine();
    const spy = vi.spyOn(client, 'rpc');

    expect(await pullCardsForFinalStretch(client, read, null, NOW)).toBe(read);
    expect(spy).not.toHaveBeenCalled();
  });
});
