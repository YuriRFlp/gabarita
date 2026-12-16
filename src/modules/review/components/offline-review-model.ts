import { deserializeStoredCard, type OfflineSnapshot } from '../actions/offline-snapshot-schema';
import { toRatingPanel, type ReviewCurrent } from '../actions/review-screen';
import type { Review } from '../actions/get-review';
import { buildOfflineReviewQueue, type PendingReview, type StoredCard } from '../domain';

export type Reveal = { cardId: string; at: Date; eventId: string };

export type OfflineReviewModel = {
  review: Review;
  /** The current card with the pending reviews applied: the base of the next rating. */
  card: StoredCard | null;
};

/** The screen of the offline review: the online queue over the snapshot and the pending reviews. */
export function buildOfflineReviewModel(input: {
  snapshot: OfflineSnapshot;
  pending: ReadonlyArray<PendingReview>;
  reveal: Reveal | null;
  rated: boolean;
  now: Date;
}): OfflineReviewModel {
  const { snapshot, pending, reveal, rated, now } = input;
  const { queue, cards } = buildOfflineReviewQueue({
    cards: snapshot.cards.map((entry) => deserializeStoredCard(entry.card)),
    pending,
    todayNewLogs: snapshot.todayNewLogs.map((log) => ({ reviewedAt: new Date(log.reviewedAt) })),
    settings: snapshot.settings,
    now,
  });
  // The snapshot has only part of the queue: what waits for the next days is not known here.
  const shownQueue = { ...queue, newWaiting: 0 };

  const item = queue.items.find((entry) => entry.cardId === reveal?.cardId) ?? queue.items[0];
  const card = item && cards.find((entry) => entry.id === item.cardId);
  const content = item && snapshot.cards.find((entry) => entry.card.id === item.cardId);
  if (!item || !card || !content) {
    return { review: { queue: shownQueue, current: null, rated }, card: null };
  }

  const current: ReviewCurrent = {
    cardId: card.id,
    kind: item.kind,
    overdue: item.overdue,
    front: content.front,
    revealed:
      reveal?.cardId === card.id
        ? {
            back: content.back,
            rating: toRatingPanel(card, reveal.at, snapshot.settings, reveal.eventId),
          }
        : null,
  };
  return { review: { queue: shownQueue, current, rated }, card };
}
