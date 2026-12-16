import { describe, expect, it } from 'vitest';
import { reviewSyncSchema, toPendingReviews, toSyncRequest } from './review-sync-schema';

const event = (overrides: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  cardId: crypto.randomUUID(),
  rating: 3,
  reviewedAt: '2026-12-15T12:00:00.000Z',
  expectedLastReview: '2026-12-14T09:30:00.000-03:00',
  ...overrides,
});

const accepts = (body: unknown) => reviewSyncSchema.safeParse(body).success;

describe('SPEC-021 CA-11 — reviewSyncSchema', () => {
  it('accepts from 1 to 200 events', () => {
    expect(accepts({ events: [event()] })).toBe(true);
    expect(accepts({ events: Array.from({ length: 200 }, () => event()) })).toBe(true);
  });

  it('refuses an empty batch and one with 201 events', () => {
    expect(accepts({ events: [] })).toBe(false);
    expect(accepts({ events: Array.from({ length: 201 }, () => event()) })).toBe(false);
  });

  it('refuses a repeated id in the batch', () => {
    const id = crypto.randomUUID();
    expect(accepts({ events: [event({ id }), event({ id })] })).toBe(false);
  });

  it.each([
    ['id that is not a uuid', { id: 'abc' }],
    ['cardId that is not a uuid', { cardId: '1' }],
    ['rating 0', { rating: 0 }],
    ['rating 5', { rating: 5 }],
    ['rating 2.5', { rating: 2.5 }],
    ['rating as a string', { rating: '3' }],
    ['reviewedAt without an offset', { reviewedAt: '2026-12-15T12:00:00' }],
    ['reviewedAt as a date only', { reviewedAt: '2026-12-15' }],
    ['expectedLastReview without an offset', { expectedLastReview: '2026-12-14T09:30:00' }],
    ['missing expectedLastReview', { expectedLastReview: undefined }],
    ['an extra field', { state: 2 }],
  ])('refuses an event with %s', (_case, overrides) => {
    expect(accepts({ events: [event(overrides)] })).toBe(false);
  });

  it('accepts expectedLastReview null for a card never reviewed', () => {
    expect(accepts({ events: [event({ expectedLastReview: null })] })).toBe(true);
  });

  it('refuses an extra field next to events and a body that is not an object', () => {
    expect(accepts({ events: [event()], userId: crypto.randomUUID() })).toBe(false);
    expect(accepts([event()])).toBe(false);
    expect(accepts(null)).toBe(false);
  });

  it('turns the request into pending reviews and back without loss', () => {
    const body = { events: [event(), event({ expectedLastReview: null, rating: 1 })] };
    const pending = toPendingReviews(reviewSyncSchema.parse(body));

    expect(pending[0]).toMatchObject({
      rating: 3,
      reviewedAt: new Date('2026-12-15T12:00:00Z'),
      expectedLastReview: new Date('2026-12-14T12:30:00Z'),
    });
    expect(pending[1]?.expectedLastReview).toBeNull();
    expect(reviewSyncSchema.parse(toSyncRequest(pending))).toEqual({
      events: body.events.map((sent) => ({
        ...sent,
        expectedLastReview: sent.expectedLastReview === null ? null : '2026-12-14T12:30:00.000Z',
      })),
    });
  });
});
