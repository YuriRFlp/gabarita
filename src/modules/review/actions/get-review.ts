import { randomUUID } from 'node:crypto';
import type { DbClient } from '@/shared/supabase';
import {
  readCardContent,
  readFsrsSettings,
  readLastAnswer,
  readReviewableCards,
  readTodayNewLogs,
  type CardContent,
  type LoadResult,
} from '../data/review-repository';
import {
  buildReviewQueue,
  countNewIntroducedToday,
  studyDayStart,
  type ReviewQueue,
} from '../domain';
import { reviewQuerySchema } from './review-query-schema';
import {
  toRatingPanel,
  toReviewBack,
  toReviewFront,
  type ReviewBack,
  type ReviewCurrent,
} from './review-screen';
import { pullCardsForFinalStretch } from './pull-cards-for-final-stretch';
import { syncPendingCards } from './sync-pending-cards';

// Server-side reader, deliberately without 'use server': not callable from the client.

export type { RatingPanel, ReviewBack, ReviewCurrent, ReviewFront } from './review-screen';

export type Review = {
  queue: ReviewQueue;
  current: ReviewCurrent | null;
  /** The page was reached by registering a rating. */
  rated: boolean;
};

async function toBack(
  client: DbClient,
  userId: string,
  content: CardContent,
): Promise<LoadResult<ReviewBack>> {
  if (content.type === 'concept') return { ok: true, value: toReviewBack(content, null) };
  const last = await readLastAnswer(client, userId, content.id);
  if (!last.ok) return last;
  return { ok: true, value: toReviewBack(content, last.value) };
}

/** The card creation must not take the queue down with it (CA-31 e). */
async function syncQuietly(client: DbClient, userId: string, now: Date): Promise<void> {
  try {
    await syncPendingCards(client, userId, now);
  } catch (error) {
    console.error('getReview: pending cards not created', error);
  }
}

/**
 * /review (SPEC-023 § 5.2): creates the pending cards, pulls cards into the final stretch
 * (SPEC-019), builds the queue of the day and loads the card of ?card= (or the first one), with its
 * back and next intervals under ?reveal=1.
 */
export async function getReview(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
  now: Date,
  newEventId: () => string = randomUUID,
): Promise<LoadResult<Review>> {
  await syncQuietly(client, userId, now);
  const [cards, logs, settings] = await Promise.all([
    readReviewableCards(client, userId),
    readTodayNewLogs(client, userId, studyDayStart(now)),
    readFsrsSettings(client, userId),
  ]);
  if (!cards.ok) return cards;
  if (!logs.ok) return logs;
  if (!settings.ok) return settings;

  const pulled = await pullCardsForFinalStretch(client, cards.value, settings.value.examDate, now);
  const queue = buildReviewQueue({
    cards: pulled,
    newIntroducedToday: countNewIntroducedToday(logs.value, now),
    newCardsPerDay: settings.value.newCardsPerDay,
    now,
  });
  const query = reviewQuerySchema.parse(searchParams);
  const rated = query.rated === '1';
  const item = queue.items.find((entry) => entry.cardId === query.card) ?? queue.items[0];
  const stored = item && pulled.find((card) => card.id === item.cardId);
  if (!item || !stored) return { ok: true, value: { queue, current: null, rated } };

  const content = await readCardContent(client, userId, item.cardId);
  if (!content.ok) return content;
  if (!content.value) return { ok: false, error: 'load_failed' };

  let revealed: ReviewCurrent['revealed'] = null;
  // Only the card named in the URL is revealed: the next one in line always shows its front.
  if (query.reveal === '1' && query.card === item.cardId) {
    const back = await toBack(client, userId, content.value);
    if (!back.ok) return back;
    revealed = {
      back: back.value,
      rating: toRatingPanel(stored, now, settings.value, newEventId()),
    };
  }

  return {
    ok: true,
    value: {
      queue,
      current: {
        cardId: item.cardId,
        kind: item.kind,
        overdue: item.overdue,
        front: toReviewFront(content.value),
        revealed,
      },
      rated,
    },
  };
}
