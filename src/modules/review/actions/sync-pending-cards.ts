import type { DbClient } from '@/shared/supabase';
import { insertQuestionCards, readCardCandidates } from '../data/review-repository';
import { planPendingCards } from '../domain';

// Server-side helper, deliberately without 'use server': not callable from the client.

/**
 * Creates the cards still missing for answers already stored: the ones from before module 3, the
 * papers that became final and the questions no longer outdated (SPEC-023 § 5.2). Idempotent; a
 * failure is logged by the repository and retried on the next visit.
 */
export async function syncPendingCards(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<{ ok: boolean }> {
  const candidates = await readCardCandidates(client, userId);
  if (!candidates.ok) return { ok: false };
  const pending = planPendingCards(candidates.value);
  if (pending.length === 0) return { ok: true };
  const inserted = await insertQuestionCards(client, userId, pending, now);
  return { ok: inserted.ok };
}
