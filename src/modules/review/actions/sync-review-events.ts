import { revalidatePath } from 'next/cache';
import type { DbClient } from '@/shared/supabase';
import {
  applyReviewEvents,
  readCards,
  readExistingReviewLogIds,
  readFsrsSettings,
} from '../data/review-repository';
import { reconcileReviewEvents, type SyncStatus } from '../domain';
import { reviewSyncSchema, toPendingReviews, type SyncResponse } from './review-sync-schema';

// Deliberately without 'use server': POST /api/review/sync calls it, because a Server Action id
// changes on every build and an offline shell saved before a deploy would call a missing action.

export type SyncFailure = 'invalid' | 'unavailable';
export type SyncResult = { ok: true; value: SyncResponse } | { ok: false; error: SyncFailure };

const UNAVAILABLE = { ok: false, error: 'unavailable' } as const;

/**
 * Applies a batch of offline reviews (SPEC-021 § 5.2, ADR-027 item 2): the server recomputes each
 * state from the stored one with the user's current settings and writes in one transaction.
 * Results follow the order of the request.
 */
export async function syncReviewEvents(
  client: DbClient,
  userId: string,
  body: unknown,
  now: Date,
): Promise<SyncResult> {
  const parsed = reviewSyncSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  const events = toPendingReviews(parsed.data);

  const [cards, existing, settings] = await Promise.all([
    readCards(
      client,
      userId,
      events.map((event) => event.cardId),
    ),
    readExistingReviewLogIds(
      client,
      events.map((event) => event.id),
    ),
    readFsrsSettings(client, userId),
  ]);
  if (!cards.ok || !existing.ok || !settings.ok) return UNAVAILABLE;

  const plan = reconcileReviewEvents(events, cards.value, existing.value, now, settings.value);
  const statuses = new Map<string, SyncStatus>(
    plan.outcomes.map((outcome) => [outcome.id, outcome.status]),
  );

  if (plan.toApply.length > 0) {
    const applied = await applyReviewEvents(
      client,
      plan.toApply.map((event) => ({
        id: event.id,
        cardId: event.cardId,
        expectedLastReview: event.expectedLastReview,
        card: event.scheduled.card,
        log: event.scheduled.log,
      })),
    );
    if (!applied.ok) return UNAVAILABLE;
    for (const result of applied.value) statuses.set(result.id, result.status);
  }

  const results: Array<{ id: string; status: SyncStatus }> = [];
  for (const event of parsed.data.events) {
    const status = statuses.get(event.id);
    // Written or not, an event without a result is sent again and comes back already_applied.
    if (status === undefined) return UNAVAILABLE;
    results.push({ id: event.id, status });
  }

  if (results.some((result) => result.status === 'applied')) revalidatePath('/topics', 'layout');
  return { ok: true, value: { results } };
}
