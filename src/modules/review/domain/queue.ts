import { calendarDate, calendarDayStart } from '@/modules/questions/domain';
import type { FsrsState, StoredCard } from './card-types';

export const LEARN_AHEAD_MINUTES = 20;

const MINUTE_MS = 60_000;

export type QueueItemKind = 'learning' | 'review' | 'new';
export type QueueItem = { cardId: string; kind: QueueItemKind; overdue: boolean };

export type ReviewQueue = {
  items: ReadonlyArray<QueueItem>;
  counts: { learning: number; review: number; new: number };
  /** New cards beyond today's limit. */
  newWaiting: number;
  /** Next learning due today (with how many wait for today), or the first day with a review due. */
  next: { kind: 'learning'; at: Date; count: number } | { kind: 'day'; date: string } | null;
  /** false when the user has no reviewable card at all. */
  hasCards: boolean;
};

export type ReviewQueueInput = {
  cards: ReadonlyArray<StoredCard>;
  newIntroducedToday: number;
  newCardsPerDay: number;
  now: Date;
  learnAheadMinutes?: number;
};

/**
 * Derived suspension (docs/04 § Questões desatualizadas; SPEC-023 Q2): a question card leaves the
 * queue while its question is outdated or annulled, keeping its FSRS state for when it returns.
 */
export function isCardReviewable(card: Pick<StoredCard, 'suspended' | 'question'>): boolean {
  if (card.suspended) return false;
  return card.question === null || !(card.question.annulled || card.question.outdated);
}

/** First instant of the current study day (America/Sao_Paulo). */
export function studyDayStart(now: Date): Date {
  return calendarDayStart(calendarDate(now));
}

/** Logs whose pre-review state is New on the current America/Sao_Paulo day. */
export function countNewIntroducedToday(
  logs: ReadonlyArray<{ state: FsrsState; reviewedAt: Date }>,
  now: Date,
): number {
  const today = calendarDate(now);
  return logs.filter((log) => log.state === 0 && calendarDate(log.reviewedAt) === today).length;
}

/** New cards still allowed today. */
export function newCardAllowance(newCardsPerDay: number, newIntroducedToday: number): number {
  return Math.max(0, newCardsPerDay - newIntroducedToday);
}

export function compareIds(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

export function byDue(a: StoredCard, b: StoredCard): number {
  return a.fsrs.due.getTime() - b.fsrs.due.getTime() || compareIds(a.id, b.id);
}

export function byCreatedAt(a: StoredCard, b: StoredCard): number {
  return a.createdAt.getTime() - b.createdAt.getTime() || compareIds(a.id, b.id);
}

export function isLearning(card: StoredCard): boolean {
  return card.fsrs.state === 1 || card.fsrs.state === 3;
}

function item(card: StoredCard, kind: QueueItemKind, overdue = false): QueueItem {
  return { cardId: card.id, kind, overdue };
}

function nextDue(waiting: ReadonlyArray<StoredCard>, today: string): ReviewQueue['next'] {
  const [first] = [...waiting].sort(byDue);
  if (first === undefined) return null;
  const day = calendarDate(first.fsrs.due);
  if (!isLearning(first) || day !== today) return { kind: 'day', date: day };
  const count = waiting.filter(
    (card) => isLearning(card) && calendarDate(card.fsrs.due) === today,
  ).length;
  return { kind: 'learning', at: first.fsrs.due, count };
}

/**
 * Daily queue (SPEC-023 § 4.2). A review card is due on the Brasília day of `due`; a learning or
 * relearning card only at the instant of `due` (Q5). New cards respect the daily limit, counted
 * by the new cards already rated today (docs/04). There is no cap on due reviews until the
 * planner exists (Q3). When nothing else is left, learning cards due within the learn-ahead
 * window are shown instead of making the user wait (Q6).
 */
export function buildReviewQueue(input: ReviewQueueInput): ReviewQueue {
  const { now } = input;
  const today = calendarDate(now);
  const reviewable = input.cards.filter(isCardReviewable);

  const learning = reviewable.filter(isLearning);
  const dueLearning = learning.filter((card) => card.fsrs.due <= now).sort(byDue);
  const dueReviews = reviewable
    .filter((card) => card.fsrs.state === 2 && calendarDate(card.fsrs.due) <= today)
    .sort(byDue);
  const newCards = reviewable.filter((card) => card.fsrs.state === 0).sort(byCreatedAt);
  const allowance = newCardAllowance(input.newCardsPerDay, input.newIntroducedToday);
  const offeredNew = newCards.slice(0, allowance);

  let items: QueueItem[] = [
    ...dueLearning.map((card) => item(card, 'learning')),
    ...dueReviews.map((card) => item(card, 'review', calendarDate(card.fsrs.due) < today)),
    ...offeredNew.map((card) => item(card, 'new')),
  ];

  if (items.length === 0) {
    const horizon = now.getTime() + (input.learnAheadMinutes ?? LEARN_AHEAD_MINUTES) * MINUTE_MS;
    items = learning
      .filter((card) => card.fsrs.due.getTime() <= horizon)
      .sort(byDue)
      .map((card) => item(card, 'learning'));
  }

  const queued = new Set(items.map((entry) => entry.cardId));
  const waiting = reviewable.filter((card) => card.fsrs.state !== 0 && !queued.has(card.id));

  return {
    items,
    counts: {
      learning: items.filter((entry) => entry.kind === 'learning').length,
      review: items.filter((entry) => entry.kind === 'review').length,
      new: items.filter((entry) => entry.kind === 'new').length,
    },
    newWaiting: newCards.length - offeredNew.length,
    next: nextDue(waiting, today),
    hasCards: reviewable.length > 0,
  };
}
