import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import type { StoredCard } from '../domain';

const data = vi.hoisted(() => ({
  readCards: vi.fn(),
  readExistingReviewLogIds: vi.fn(),
  readFsrsSettings: vi.fn(),
  applyReviewEvents: vi.fn(),
}));
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock('../data/review-repository', () => data);
vi.mock('next/cache', () => ({ revalidatePath }));

import { syncReviewEvents } from './sync-review-events';

const { client } = createFakeTablesClient();
const NOW = new Date('2026-12-15T12:00:00Z');
const BASE = new Date('2026-12-04T10:00:00Z');

function storedCard(id: string): StoredCard {
  return {
    id,
    type: 'concept',
    questionId: null,
    subtopicId: null,
    suspended: false,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    fsrs: {
      due: new Date('2026-12-15T11:00:00Z'),
      stability: 10,
      difficulty: 5,
      elapsedDays: 11,
      scheduledDays: 10,
      learningSteps: 0,
      reps: 2,
      lapses: 0,
      state: 2,
      lastReview: BASE,
    },
    question: null,
  };
}

const cardA = crypto.randomUUID();
const cardB = crypto.randomUUID();

function event(cardId: string, reviewedAt: string, expectedLastReview: string | null) {
  return { id: crypto.randomUUID(), cardId, rating: 3, reviewedAt, expectedLastReview };
}

beforeEach(() => {
  vi.resetAllMocks();
  data.readCards.mockResolvedValue({
    ok: true,
    value: new Map([
      [cardA, storedCard(cardA)],
      [cardB, storedCard(cardB)],
    ]),
  });
  data.readExistingReviewLogIds.mockResolvedValue({ ok: true, value: new Set() });
  data.readFsrsSettings.mockResolvedValue({
    ok: true,
    value: { desiredRetention: 0.9, newCardsPerDay: 20, examDate: null },
  });
  data.applyReviewEvents.mockImplementation(async (_client, rows: Array<{ id: string }>) => ({
    ok: true,
    value: rows.map((row) => ({ id: row.id, status: 'applied' })),
  }));
});

describe('syncReviewEvents', () => {
  it('answers invalid without reading or writing', async () => {
    expect(await syncReviewEvents(client, 'u', { events: [] }, NOW)).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(data.readCards).not.toHaveBeenCalled();
    expect(data.applyReviewEvents).not.toHaveBeenCalled();
  });

  it('writes the chain of a card in reviewedAt order and answers in the order of the request', async () => {
    const later = event(cardA, '2026-12-15T11:00:00Z', '2026-12-15T10:00:00.000Z');
    const earlier = event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString());
    const stale = event(cardB, '2026-12-15T10:30:00Z', '2026-12-01T00:00:00Z');

    const result = await syncReviewEvents(client, 'u', { events: [later, stale, earlier] }, NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          { id: later.id, status: 'applied' },
          { id: stale.id, status: 'stale' },
          { id: earlier.id, status: 'applied' },
        ],
      },
    });
    const [, rows] = data.applyReviewEvents.mock.calls[0]!;
    expect(rows.map((row: { id: string }) => row.id)).toEqual([earlier.id, later.id]);
    expect(rows[1].expectedLastReview).toEqual(new Date('2026-12-15T10:00:00Z'));
    expect(revalidatePath).toHaveBeenCalledWith('/topics', 'layout');
  });

  it('reads the cards and the log ids of the batch in one call each', async () => {
    const events = [
      event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString()),
      event(cardB, '2026-12-15T10:00:00Z', BASE.toISOString()),
    ];

    await syncReviewEvents(client, 'user-1', { events }, NOW);

    expect(data.readCards).toHaveBeenCalledTimes(1);
    expect(data.readCards).toHaveBeenCalledWith(client, 'user-1', [cardA, cardB]);
    expect(data.readExistingReviewLogIds).toHaveBeenCalledWith(
      client,
      events.map((sent) => sent.id),
    );
  });

  it('does not call the database function when nothing is left to apply', async () => {
    const sent = event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString());
    data.readExistingReviewLogIds.mockResolvedValue({ ok: true, value: new Set([sent.id]) });

    expect(await syncReviewEvents(client, 'u', { events: [sent] }, NOW)).toEqual({
      ok: true,
      value: { results: [{ id: sent.id, status: 'already_applied' }] },
    });
    expect(data.applyReviewEvents).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(['readCards', 'readExistingReviewLogIds', 'readFsrsSettings'] as const)(
    'answers unavailable when %s fails',
    async (reader) => {
      data[reader].mockResolvedValue({ ok: false, error: 'load_failed' });
      const events = [event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString())];

      expect(await syncReviewEvents(client, 'u', { events }, NOW)).toEqual({
        ok: false,
        error: 'unavailable',
      });
      expect(data.applyReviewEvents).not.toHaveBeenCalled();
    },
  );

  it('answers unavailable when the write fails', async () => {
    data.applyReviewEvents.mockResolvedValue({ ok: false, error: 'write_failed' });
    const events = [event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString())];

    expect(await syncReviewEvents(client, 'u', { events }, NOW)).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers unavailable when the database leaves an event without a status', async () => {
    data.applyReviewEvents.mockResolvedValue({ ok: true, value: [] });
    const events = [event(cardA, '2026-12-15T10:00:00Z', BASE.toISOString())];

    expect(await syncReviewEvents(client, 'u', { events }, NOW)).toEqual({
      ok: false,
      error: 'unavailable',
    });
  });
});
