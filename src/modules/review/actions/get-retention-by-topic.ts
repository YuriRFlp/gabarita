import type { DbClient } from '@/shared/supabase';
import { readRetentionCards, type LoadResult } from '../data/review-repository';
import { averageRetentionByTopic } from '../domain';

// Server-side reader, deliberately without 'use server': not callable from the client.

/** Mean retrievability (0 to 1) per topic; a topic without a reviewed card is absent. */
export async function getRetentionByTopic(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<LoadResult<ReadonlyMap<string, number>>> {
  const cards = await readRetentionCards(client, userId);
  if (!cards.ok) return cards;
  return { ok: true, value: averageRetentionByTopic(cards.value, now) };
}
