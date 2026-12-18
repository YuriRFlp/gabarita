import type { ContentSource } from '@/modules/questions/domain';

export type {
  ConfidenceLevel,
  ContentSource,
  QuestionFormat,
  QuestionOption,
} from '@/modules/questions/domain';
export {
  CONFIDENCE_LEVELS,
  CONTENT_SOURCES,
  OPTION_LETTERS,
  QUESTION_FORMATS,
} from '@/modules/questions/domain';

export type ReviewSettings = {
  desiredRetention: number;
  newCardsPerDay: number;
  /** settings.target_exam_date, 'YYYY-MM-DD'; null without a date (SPEC-019). */
  examDate: string | null;
};

/** The defaults of the settings columns, for a user without a settings row (SPEC-023 Q12). */
export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  desiredRetention: 0.9,
  newCardsPerDay: 20,
  examDate: null,
};

export type CardType = 'question' | 'concept';
/** cards.state: 0 New, 1 Learning, 2 Review, 3 Relearning. */
export type FsrsState = 0 | 1 | 2 | 3;
/** 1 Errei, 2 Difícil, 3 Bom, 4 Fácil. */
export type Rating = 1 | 2 | 3 | 4;

export type FsrsCardState = {
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: FsrsState;
  lastReview: Date | null;
};

/** One review_logs row; state, stability and difficulty are the values before the review. */
export type ReviewLogEntry = {
  rating: Rating;
  state: FsrsState;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  lastElapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reviewedAt: Date;
};

export type StoredCard = {
  id: string;
  type: CardType;
  questionId: string | null;
  subtopicId: string | null;
  suspended: boolean;
  createdAt: Date;
  fsrs: FsrsCardState;
  /** null for concept cards. */
  question: { annulled: boolean; outdated: boolean } | null;
};

/** A concept card to be written by SPEC-018 (tutor) or SPEC-012 (summary). */
export type ConceptCardDraft = {
  subtopicId: string;
  front: string;
  back: string;
  source: ContentSource;
};
