import { randomUUID } from 'node:crypto';
import type { DbClient } from '@/shared/supabase';
import {
  readCardContent,
  readFsrsSettings,
  readLastAnswer,
  readReviewableCards,
  readTodayNewLogs,
  type CardContent,
  type LastAnswer,
  type LoadResult,
  type QuestionCardContent,
} from '../data/review-repository';
import {
  buildReviewQueue,
  countNewIntroducedToday,
  previewIntervals,
  studyDayStart,
  type QueueItemKind,
  type Rating,
  type ReviewQueue,
  type ReviewSettings,
  type StoredCard,
} from '../domain';
import { reviewQuerySchema } from './review-query-schema';
import { syncPendingCards } from './sync-pending-cards';

// Server-side reader, deliberately without 'use server': not callable from the client.

export type ReviewFront =
  | {
      type: 'question';
      question: Pick<QuestionCardContent, 'id' | 'format' | 'baseText' | 'statement' | 'options'>;
      origin: Pick<QuestionCardContent, 'paper' | 'number' | 'source' | 'reviewedAt'>;
    }
  | { type: 'concept'; front: string };

export type ReviewBack =
  | {
      type: 'question';
      answerKey: string | null;
      commentaryMd: string | null;
      commentaryByAI: boolean;
      lastAnswer: LastAnswer | null;
    }
  | { type: 'concept'; text: string };

export type RatingPanel = {
  cardId: string;
  /** New on every render: resending the same form is idempotent (CA-20). */
  eventId: string;
  /** ISO instant of the state the form was built on; '' when never reviewed (CA-21). */
  expectedLastReview: string;
  intervals: Readonly<Record<Rating, string>>;
};

export type ReviewCurrent = {
  cardId: string;
  kind: QueueItemKind;
  overdue: boolean;
  front: ReviewFront;
  /** null until "Mostrar resposta". */
  revealed: { back: ReviewBack; rating: RatingPanel } | null;
};

export type Review = {
  queue: ReviewQueue;
  current: ReviewCurrent | null;
  /** The page was reached by registering a rating. */
  rated: boolean;
};

function toFront(content: CardContent): ReviewFront {
  if (content.type === 'concept') return { type: 'concept', front: content.front };
  const { id, format, baseText, statement, options, paper, number, source, reviewedAt } = content;
  return {
    type: 'question',
    question: { id, format, baseText, statement, options },
    origin: { paper, number, source, reviewedAt },
  };
}

function ratingPanel(
  card: StoredCard,
  now: Date,
  settings: ReviewSettings,
  eventId: string,
): RatingPanel {
  const preview = previewIntervals(card.id, card.fsrs, now, settings);
  return {
    cardId: card.id,
    eventId,
    expectedLastReview: card.fsrs.lastReview?.toISOString() ?? '',
    intervals: {
      1: preview[1].label,
      2: preview[2].label,
      3: preview[3].label,
      4: preview[4].label,
    },
  };
}

async function toBack(
  client: DbClient,
  userId: string,
  content: CardContent,
): Promise<LoadResult<ReviewBack>> {
  if (content.type === 'concept') {
    return { ok: true, value: { type: 'concept', text: content.back } };
  }
  const last = await readLastAnswer(client, userId, content.id);
  if (!last.ok) return last;
  return {
    ok: true,
    value: {
      type: 'question',
      answerKey: content.answerKey,
      commentaryMd: content.commentaryMd,
      commentaryByAI:
        content.commentarySource === 'ai_manual' || content.commentarySource === 'ai_api',
      lastAnswer: last.value,
    },
  };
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
 * /review (SPEC-023 § 5.2): creates the pending cards, builds the queue of the day and loads the
 * card of ?card= (or the first one), with its back and next intervals under ?reveal=1.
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

  const queue = buildReviewQueue({
    cards: cards.value,
    newIntroducedToday: countNewIntroducedToday(logs.value, now),
    newCardsPerDay: settings.value.newCardsPerDay,
    now,
  });
  const query = reviewQuerySchema.parse(searchParams);
  const rated = query.rated === '1';
  const item = queue.items.find((entry) => entry.cardId === query.card) ?? queue.items[0];
  const stored = item && cards.value.find((card) => card.id === item.cardId);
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
      rating: ratingPanel(stored, now, settings.value, newEventId()),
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
        front: toFront(content.value),
        revealed,
      },
      rated,
    },
  };
}
