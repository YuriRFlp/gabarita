import type { DbClient } from '@/shared/supabase';
import { setCardDues } from '../data/review-repository';
import { applyFinalPassMoves, planFinalPassPull, type StoredCard } from '../domain';

// Server-side step of /review, deliberately without 'use server': not callable from the client.

/**
 * Writes the plan and returns the cards with the dues as stored; on failure, logs and returns them
 * unchanged. The pull is idempotent, so a failure is fixed the next time /review opens (SPEC-019 § 7).
 */
export async function pullCardsForFinalStretch(
  client: DbClient,
  cards: ReadonlyArray<StoredCard>,
  examDate: string | null,
  now: Date,
): Promise<ReadonlyArray<StoredCard>> {
  const plan = planFinalPassPull(cards, examDate, now);
  if (plan.length === 0) return cards;

  const written = await setCardDues(client, plan);
  if (!written.ok) {
    console.error('pullCardsForFinalStretch: dues not written');
    return cards;
  }
  const moved = new Set(
    written.value.filter((row) => row.status === 'moved').map((row) => row.cardId),
  );
  return applyFinalPassMoves(
    cards,
    plan.filter((move) => moved.has(move.cardId)),
  );
}
