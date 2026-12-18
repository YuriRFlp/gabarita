import { addDays, calendarDate, calendarDayStart } from '@/modules/questions/domain';
import {
  FINAL_STRETCH_WEEKS,
  calendarDaysBetween,
  finalStretchDays,
} from '@/modules/settings/domain';
import type { FsrsCardState, StoredCard } from './card-types';
import { byDue } from './queue';

const FINAL_STRETCH_LENGTH = FINAL_STRETCH_WEEKS * 7;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Day offset in [0, length) from the card id and its reps (FNV-1a); no randomness. */
export function finalPassDayIndex(cardId: string, reps: number, length: number): number {
  let hash = FNV_OFFSET_BASIS;
  for (const char of `${cardId}:${reps}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash % length;
}

/**
 * The library's next state, unless the review is before the final stretch and the natural due falls
 * after its last day: then due = start (America/Sao_Paulo) of the final-stretch day picked by
 * finalPassDayIndex, raised to the latest natural due of a lower rating that stays before the eve,
 * and scheduledDays follows it. Stability and difficulty are never touched.
 *
 * `lowerRatings` are the library's natural states for the lower ratings of the same review. The
 * picked day is shared by all ratings, so a lower rating left on its natural due before the eve
 * could fall after it; that due is a floor, so a higher rating never comes earlier.
 */
export function placeForFinalPass(
  cardId: string,
  next: FsrsCardState,
  reviewedAt: Date,
  examDate: string | null,
  lowerRatings: ReadonlyArray<FsrsCardState> = [],
): FsrsCardState {
  if (examDate === null) return next;
  const { first, last } = finalStretchDays(examDate);
  const reviewDay = calendarDate(reviewedAt);
  if (reviewDay >= first || calendarDate(next.due) <= last) return next;

  const picked = calendarDayStart(
    addDays(first, finalPassDayIndex(cardId, next.reps, FINAL_STRETCH_LENGTH)),
  );
  // Learning steps in minutes are not compared: the review card comes back in days anyway.
  const floor = lowerRatings
    .filter((lower) => lower.state === 2 && calendarDate(lower.due) <= last)
    .reduce((latest, lower) => Math.max(latest, lower.due.getTime()), picked.getTime());
  const due = new Date(floor);
  return { ...next, due, scheduledDays: calendarDaysBetween(reviewDay, calendarDate(due)) };
}

export type FinalPassMove = {
  cardId: string;
  expectedLastReview: Date | null;
  expectedDue: Date;
  due: Date;
};

function needsFinalPass(card: StoredCard, first: string, last: string): boolean {
  const { state, due, lastReview } = card.fsrs;
  if (state === 0 || calendarDate(due) <= last) return false;
  return lastReview === null || calendarDate(lastReview) < first;
}

/**
 * Non-new cards due after the last final-stretch day and last reviewed before its first day, spread
 * in due order (then id) over the days from max(tomorrow, first) to last. Empty when no day is left.
 */
export function planFinalPassPull(
  cards: ReadonlyArray<StoredCard>,
  examDate: string | null,
  now: Date,
): ReadonlyArray<FinalPassMove> {
  if (examDate === null) return [];
  const { first, last } = finalStretchDays(examDate);
  const tomorrow = addDays(calendarDate(now), 1);
  const start = tomorrow > first ? tomorrow : first;
  if (start > last) return [];

  const dayCount = calendarDaysBetween(start, last) + 1;
  const eligible = cards.filter((card) => needsFinalPass(card, first, last)).sort(byDue);
  // Consecutive blocks keep the due order across days and never put more than ceil(n / days) on one.
  return eligible.map((card, index) => ({
    cardId: card.id,
    expectedLastReview: card.fsrs.lastReview,
    expectedDue: card.fsrs.due,
    due: calendarDayStart(addDays(start, Math.floor((index * dayCount) / eligible.length))),
  }));
}

export function applyFinalPassMoves(
  cards: ReadonlyArray<StoredCard>,
  moves: ReadonlyArray<FinalPassMove>,
): ReadonlyArray<StoredCard> {
  const dues = new Map(moves.map((move) => [move.cardId, move.due]));
  return cards.map((card) => {
    const due = dues.get(card.id);
    return due === undefined ? card : { ...card, fsrs: { ...card.fsrs, due } };
  });
}
