import { addDays, calendarDate } from '@/modules/questions/domain';
import type { FsrsCardState, FsrsState, Rating, ReviewSettings, StoredCard } from './card-types';
import {
  buildReviewQueue,
  byCreatedAt,
  byDue,
  compareIds,
  countNewIntroducedToday,
  isCardReviewable,
  isLearning,
  newCardAllowance,
  type ReviewQueue,
} from './queue';
import { scheduleReview, type FsrsSettings, type ScheduledReview } from './scheduling';

export const SNAPSHOT_CARD_LIMIT = 100;
export const FUTURE_TOLERANCE_MINUTES = 5;

const MINUTE_MS = 60_000;

export type PendingReview = {
  id: string;
  cardId: string;
  rating: Rating;
  reviewedAt: Date;
  /** lastReview of the card the rating was computed on; null when never reviewed. */
  expectedLastReview: Date | null;
};

export type LocalReviewLog = { state: FsrsState; reviewedAt: Date };

/**
 * Cards a device needs to review until the end of tomorrow (America/Sao_Paulo), in queue order
 * (SPEC-021 CA-4): every reviewable learning card, reviews due by tomorrow, and new cards for what
 * is left of today's limit plus tomorrow's.
 */
export function selectSnapshotCards(input: {
  cards: ReadonlyArray<StoredCard>;
  newIntroducedToday: number;
  newCardsPerDay: number;
  now: Date;
  limit?: number;
}): ReadonlyArray<StoredCard> {
  const tomorrow = addDays(calendarDate(input.now), 1);
  const reviewable = input.cards.filter(isCardReviewable);

  const learning = reviewable.filter(isLearning).sort(byDue);
  const reviews = reviewable
    .filter((card) => card.fsrs.state === 2 && calendarDate(card.fsrs.due) <= tomorrow)
    .sort(byDue);
  const newCount =
    newCardAllowance(input.newCardsPerDay, input.newIntroducedToday) + input.newCardsPerDay;
  const newCards = reviewable
    .filter((card) => card.fsrs.state === 0)
    .sort(byCreatedAt)
    .slice(0, newCount);

  return [...learning, ...reviews, ...newCards].slice(0, input.limit ?? SNAPSHOT_CARD_LIMIT);
}

function byReviewedAt(a: PendingReview, b: PendingReview): number {
  return a.reviewedAt.getTime() - b.reviewedAt.getTime() || compareIds(a.id, b.id);
}

export function sortPending(pending: ReadonlyArray<PendingReview>): ReadonlyArray<PendingReview> {
  return [...pending].sort(byReviewedAt);
}

export type ReplayResult = {
  cards: ReadonlyArray<StoredCard>;
  localLogs: ReadonlyArray<LocalReviewLog>;
  ignored: ReadonlyArray<string>;
};

/** Display-only state: applies pending reviews in reviewedAt order with scheduleReview (CA-5). */
export function replayPendingReviews(
  cards: ReadonlyArray<StoredCard>,
  pending: ReadonlyArray<PendingReview>,
  settings: FsrsSettings,
): ReplayResult {
  const states = new Map(cards.map((card) => [card.id, card.fsrs]));
  const localLogs: LocalReviewLog[] = [];
  const ignored: string[] = [];

  for (const event of sortPending(pending)) {
    const state = states.get(event.cardId);
    if (state === undefined) {
      ignored.push(event.id);
      continue;
    }
    const scheduled = scheduleReview(event.cardId, state, event.rating, event.reviewedAt, settings);
    states.set(event.cardId, scheduled.card);
    localLogs.push({ state: scheduled.log.state, reviewedAt: scheduled.log.reviewedAt });
  }

  return {
    cards: cards.map((card) => ({ ...card, fsrs: states.get(card.id) ?? card.fsrs })),
    localLogs,
    ignored,
  };
}

export type OfflineReviewQueue = ReplayResult & { queue: ReviewQueue };

/**
 * The offline queue is the online one over the replayed cards (CA-6). The snapshot's new-card logs
 * may be from an earlier day, so they go through the same day filter as the local ones.
 */
export function buildOfflineReviewQueue(input: {
  cards: ReadonlyArray<StoredCard>;
  pending: ReadonlyArray<PendingReview>;
  todayNewLogs: ReadonlyArray<{ reviewedAt: Date }>;
  settings: ReviewSettings;
  now: Date;
}): OfflineReviewQueue {
  const replay = replayPendingReviews(input.cards, input.pending, input.settings);
  const snapshotLogs = input.todayNewLogs.map((log) => ({ state: 0 as const, ...log }));
  const queue = buildReviewQueue({
    cards: replay.cards,
    newIntroducedToday: countNewIntroducedToday([...snapshotLogs, ...replay.localLogs], input.now),
    newCardsPerDay: input.settings.newCardsPerDay,
    now: input.now,
  });
  return { ...replay, queue };
}

export type SyncStatus =
  'applied' | 'already_applied' | 'stale' | 'not_found' | 'removed' | 'rejected';

export type SyncPlan = {
  /** Events decided without writing. */
  outcomes: ReadonlyArray<{ id: string; status: Exclude<SyncStatus, 'applied'> }>;
  /** Chained per card; the database lock still decides applied, already_applied, stale or not_found. */
  toApply: ReadonlyArray<{
    id: string;
    cardId: string;
    expectedLastReview: Date | null;
    scheduled: ScheduledReview;
  }>;
};

type Chain = { state: FsrsCardState; broken: boolean };

function sameInstant(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

function isClockAhead(event: PendingReview, now: Date): boolean {
  return event.reviewedAt.getTime() - now.getTime() > FUTURE_TOLERANCE_MINUTES * MINUTE_MS;
}

function isNotAfterBase(event: PendingReview): boolean {
  return (
    event.expectedLastReview !== null &&
    event.reviewedAt.getTime() <= event.expectedLastReview.getTime()
  );
}

/**
 * Server-side decision for offline events (SPEC-021 CA-8, ADR-027 item 2). Each card's events are
 * chained in reviewedAt order from the stored state; an event is applied only on the base the
 * device computed it on, and once a base is refused the rest of that card's chain was computed on
 * it too, so it is stale as well.
 */
export function reconcileReviewEvents(
  events: ReadonlyArray<PendingReview>,
  cards: ReadonlyMap<string, StoredCard>,
  existingLogIds: ReadonlySet<string>,
  now: Date,
  settings: FsrsSettings,
): SyncPlan {
  const outcomes: Array<SyncPlan['outcomes'][number]> = [];
  const toApply: Array<SyncPlan['toApply'][number]> = [];
  const chains = new Map<string, Chain>();

  for (const event of sortPending(events)) {
    const card = cards.get(event.cardId);
    if (existingLogIds.has(event.id)) {
      outcomes.push({ id: event.id, status: 'already_applied' });
      continue;
    }
    if (card === undefined) {
      outcomes.push({ id: event.id, status: 'not_found' });
      continue;
    }
    if (!isCardReviewable(card)) {
      outcomes.push({ id: event.id, status: 'removed' });
      continue;
    }
    if (isClockAhead(event, now) || isNotAfterBase(event)) {
      outcomes.push({ id: event.id, status: 'rejected' });
      continue;
    }
    const chain = chains.get(card.id) ?? { state: card.fsrs, broken: false };
    if (chain.broken || !sameInstant(event.expectedLastReview, chain.state.lastReview)) {
      chains.set(card.id, { ...chain, broken: true });
      outcomes.push({ id: event.id, status: 'stale' });
      continue;
    }
    const scheduled = scheduleReview(
      card.id,
      chain.state,
      event.rating,
      event.reviewedAt,
      settings,
    );
    toApply.push({
      id: event.id,
      cardId: card.id,
      expectedLastReview: chain.state.lastReview,
      scheduled,
    });
    chains.set(card.id, { state: scheduled.card, broken: false });
  }

  return { outcomes, toApply };
}

export type SettledSnapshot = {
  cards: ReadonlyArray<StoredCard>;
  newLogs: ReadonlyArray<{ reviewedAt: Date }>;
};

/**
 * Carries the server's answers into the downloaded cards, so a sent review does not come back:
 * a written one moves its card forward, and a refused one (stale, removed, not found) takes the
 * card out until the next download. Only a card still at the base of the event is touched; any
 * other was downloaded after it and is already newer. A rejected clock changes nothing.
 */
export function settleSnapshot(
  cards: ReadonlyArray<StoredCard>,
  events: ReadonlyArray<PendingReview>,
  results: ReadonlyArray<{ id: string; status: SyncStatus }>,
  settings: FsrsSettings,
): SettledSnapshot {
  const statuses = new Map(results.map((result) => [result.id, result.status]));
  const byId = new Map(cards.map((card) => [card.id, card]));
  const newLogs: Array<{ reviewedAt: Date }> = [];

  for (const event of sortPending(events)) {
    const status = statuses.get(event.id);
    const card = byId.get(event.cardId);
    if (status === undefined || status === 'rejected' || card === undefined) continue;
    if (!sameInstant(event.expectedLastReview, card.fsrs.lastReview)) continue;
    if (status !== 'applied' && status !== 'already_applied') {
      byId.delete(card.id);
      continue;
    }
    const scheduled = scheduleReview(card.id, card.fsrs, event.rating, event.reviewedAt, settings);
    if (card.fsrs.state === 0) newLogs.push({ reviewedAt: event.reviewedAt });
    byId.set(card.id, { ...card, fsrs: scheduled.card });
  }

  return { cards: [...byId.values()], newLogs };
}
