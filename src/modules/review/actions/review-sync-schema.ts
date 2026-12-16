import { z } from 'zod';
import { SYNC_BATCH_SIZE, type PendingReview, type SyncStatus } from '../domain';

const isoInstant = z.iso.datetime({ offset: true });

export const reviewSyncSchema = z.strictObject({
  events: z
    .array(
      z.strictObject({
        id: z.uuid(),
        cardId: z.uuid(),
        rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        reviewedAt: isoInstant,
        expectedLastReview: isoInstant.nullable(),
      }),
    )
    .min(1)
    .max(SYNC_BATCH_SIZE)
    .refine((events) => new Set(events.map((event) => event.id)).size === events.length),
});

export type ReviewSyncRequest = z.infer<typeof reviewSyncSchema>;

export type SyncResponse = { results: ReadonlyArray<{ id: string; status: SyncStatus }> };

/** The body the device sends for a batch of pending reviews. */
export function toSyncRequest(events: ReadonlyArray<PendingReview>): ReviewSyncRequest {
  return {
    events: events.map((event) => ({
      id: event.id,
      cardId: event.cardId,
      rating: event.rating,
      reviewedAt: event.reviewedAt.toISOString(),
      expectedLastReview: event.expectedLastReview?.toISOString() ?? null,
    })),
  };
}

export function toPendingReviews(request: ReviewSyncRequest): PendingReview[] {
  return request.events.map((event) => ({
    id: event.id,
    cardId: event.cardId,
    rating: event.rating,
    reviewedAt: new Date(event.reviewedAt),
    expectedLastReview:
      event.expectedLastReview === null ? null : new Date(event.expectedLastReview),
  }));
}
