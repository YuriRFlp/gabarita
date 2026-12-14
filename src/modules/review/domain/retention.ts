import type { StoredCard } from './card-types';
import { isCardReviewable } from './queue';
import { cardRetrievability } from './scheduling';

/** A question card counts for each topic of its question; a concept card for its subtopic's topic. */
export type RetentionCard = Pick<StoredCard, 'suspended' | 'question' | 'fsrs'> & {
  topicIds: ReadonlyArray<string>;
};

/**
 * Mean retrievability per topic; topics without a reviewed, reviewable card are absent. A card never
 * reviewed has no stability, so it stays out instead of counting as 0 (SPEC-023 Q7).
 */
export function averageRetentionByTopic(
  cards: ReadonlyArray<RetentionCard>,
  now: Date,
): ReadonlyMap<string, number> {
  const totals = new Map<string, { sum: number; count: number }>();
  for (const card of cards) {
    if (card.fsrs.state === 0 || !isCardReviewable(card)) continue;
    const retrievability = cardRetrievability(card.fsrs, now);
    for (const topicId of new Set(card.topicIds)) {
      const total = totals.get(topicId) ?? { sum: 0, count: 0 };
      totals.set(topicId, { sum: total.sum + retrievability, count: total.count + 1 });
    }
  }
  return new Map([...totals].map(([topicId, { sum, count }]) => [topicId, sum / count]));
}
