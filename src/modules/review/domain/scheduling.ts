import {
  fsrs,
  GenSeedStrategyWithCardId,
  generatorParameters,
  Rating as FsrsRating,
  State,
  StrategyMode,
  type Card,
  type FSRS,
  type Grade,
} from 'ts-fsrs';
import type { FsrsCardState, FsrsState, Rating, ReviewLogEntry } from './card-types';
import { placeForFinalPass } from './exam-schedule';

export type FsrsSettings = { desiredRetention: number; examDate: string | null };
export type ScheduledReview = { card: FsrsCardState; log: ReviewLogEntry };
export type IntervalPreview = { due: Date; label: string };

export const RATINGS: ReadonlyArray<Rating> = [1, 2, 3, 4];

const TO_GRADE: Record<Rating, Grade> = {
  1: FsrsRating.Again,
  2: FsrsRating.Hard,
  3: FsrsRating.Good,
  4: FsrsRating.Easy,
};
const TO_STATE: Record<FsrsState, State> = {
  0: State.New,
  1: State.Learning,
  2: State.Review,
  3: State.Relearning,
};
const FROM_STATE: Record<State, FsrsState> = {
  [State.New]: 0,
  [State.Learning]: 1,
  [State.Review]: 2,
  [State.Relearning]: 3,
};

const SEED_FIELD = 'card_id';

/**
 * The only place that builds the scheduler (SPEC-023 § 5.2). The fuzz is seeded by card and reps:
 * the default seed uses the review instant, so the interval written would differ from the one shown
 * on the button (CA-29). Short-term steps are the library defaults: 1 and 10 min, relearning 10 min
 * (Q6).
 */
function scheduler(settings: FsrsSettings): FSRS {
  return fsrs(
    generatorParameters({
      request_retention: settings.desiredRetention,
      enable_fuzz: true,
      enable_short_term: true,
    }),
  ).useStrategy(StrategyMode.SEED, GenSeedStrategyWithCardId(SEED_FIELD));
}

function toLibraryCard(card: FsrsCardState): Card {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: TO_STATE[card.state],
    ...(card.lastReview === null ? {} : { last_review: card.lastReview }),
  };
}

// elapsed_days and last_elapsed_days are deprecated in ts-fsrs 5 and removed in 6; the columns are
// not null, so they keep what the library returns (SPEC-023 § 7).
function fromLibraryCard(card: Card): FsrsCardState {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: FROM_STATE[card.state],
    lastReview: card.last_review ?? null,
  };
}

export function scheduleReview(
  cardId: string,
  card: FsrsCardState,
  rating: Rating,
  now: Date,
  settings: FsrsSettings,
): ScheduledReview {
  const seeded = { ...toLibraryCard(card), [SEED_FIELD]: cardId };
  const outcomes = scheduler(settings).repeat(seeded, now);
  const result = outcomes[TO_GRADE[rating]];
  const lowerRatings = RATINGS.filter((lower) => lower < rating).map((lower) =>
    fromLibraryCard(outcomes[TO_GRADE[lower]].card),
  );
  return {
    card: placeForFinalPass(
      cardId,
      fromLibraryCard(result.card),
      now,
      settings.examDate,
      lowerRatings,
    ),
    log: {
      rating,
      state: FROM_STATE[result.log.state],
      due: result.log.due,
      stability: result.log.stability,
      difficulty: result.log.difficulty,
      elapsedDays: result.log.elapsed_days,
      lastElapsedDays: result.log.last_elapsed_days,
      scheduledDays: result.log.scheduled_days,
      learningSteps: result.log.learning_steps,
      reviewedAt: result.log.review,
    },
  };
}

export function previewIntervals(
  cardId: string,
  card: FsrsCardState,
  now: Date,
  settings: FsrsSettings,
): Record<Rating, IntervalPreview> {
  const preview = (rating: Rating): IntervalPreview => {
    const { due } = scheduleReview(cardId, card, rating, now, settings).card;
    return { due, label: formatInterval(now, due) };
  };
  return { 1: preview(1), 2: preview(2), 3: preview(3), 4: preview(4) };
}

/** The forgetting curve depends on the model weights only, not on the desired retention. */
const defaultScheduler = fsrs();

/** Probability of recall (0 to 1) at `now`; 0 for a card never reviewed. */
export function cardRetrievability(card: FsrsCardState, now: Date): number {
  return defaultScheduler.get_retrievability(toLibraryCard(card), now, false);
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;

const oneDecimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function withUnit(value: number, singular: string, plural: string): string {
  const rounded = Math.round(value * 10) / 10;
  return `${oneDecimal.format(rounded)} ${rounded < 2 ? singular : plural}`;
}

/** Label of a rating button, in Portuguese, from the gap between two instants (SPEC-023 CA-17). */
export function formatInterval(from: Date, to: Date): string {
  const gap = Math.max(0, to.getTime() - from.getTime());
  const minutes = Math.max(1, Math.round(gap / MINUTE_MS));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(gap / HOUR_MS);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(gap / DAY_MS);
  if (days <= DAYS_PER_MONTH) return days === 1 ? '1 dia' : `${days} dias`;
  if (days <= DAYS_PER_YEAR) return withUnit(days / DAYS_PER_MONTH, 'mês', 'meses');
  return withUnit(days / DAYS_PER_YEAR, 'ano', 'anos');
}
