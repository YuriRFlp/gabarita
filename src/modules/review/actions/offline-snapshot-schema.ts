import { z } from 'zod';
import {
  CONFIDENCE_LEVELS,
  CONTENT_SOURCES,
  OPTION_LETTERS,
  QUESTION_FORMATS,
  type FsrsCardState,
  type ReviewSettings,
  type StoredCard,
} from '../domain';
import type { ReviewBack, ReviewFront } from './review-screen';

/** A snapshot of another version is discarded and downloaded again (SPEC-021 § 5.5). */
export const OFFLINE_SNAPSHOT_VERSION = 2;

export type SerializedStoredCard = Omit<StoredCard, 'createdAt' | 'fsrs'> & {
  createdAt: string;
  fsrs: Omit<FsrsCardState, 'due' | 'lastReview'> & { due: string; lastReview: string | null };
};

export type OfflineSnapshotCard = {
  card: SerializedStoredCard;
  front: ReviewFront;
  back: ReviewBack;
};

export type OfflineSnapshot = {
  version: typeof OFFLINE_SNAPSHOT_VERSION;
  userId: string;
  generatedAt: string;
  settings: ReviewSettings;
  todayNewLogs: ReadonlyArray<{ reviewedAt: string }>;
  cards: ReadonlyArray<OfflineSnapshotCard>;
};

const isoInstant = z.iso.datetime({ offset: true });
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Dates inside front and back arrive as ISO strings from the network and may already be Date
 * objects when read back from IndexedDB, which stores them by structured clone.
 */
const instant = z.union([z.date(), isoInstant.transform((value) => new Date(value))]);

const fsrsSchema = z.strictObject({
  due: isoInstant,
  stability: z.number(),
  difficulty: z.number(),
  elapsedDays: z.number(),
  scheduledDays: z.number(),
  learningSteps: z.number().int(),
  reps: z.number().int(),
  lapses: z.number().int(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReview: isoInstant.nullable(),
});

const cardSchema = z.strictObject({
  id: z.uuid(),
  type: z.enum(['question', 'concept']),
  questionId: z.uuid().nullable(),
  subtopicId: z.string().nullable(),
  suspended: z.boolean(),
  createdAt: isoInstant,
  fsrs: fsrsSchema,
  question: z.strictObject({ annulled: z.boolean(), outdated: z.boolean() }).nullable(),
});

const contentSource = z.enum(CONTENT_SOURCES);

const frontSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('question'),
    question: z.strictObject({
      id: z.uuid(),
      format: z.enum(QUESTION_FORMATS),
      baseText: z.string().nullable(),
      statement: z.string(),
      options: z
        .array(z.strictObject({ letter: z.enum(OPTION_LETTERS), text: z.string() }))
        .nullable(),
    }),
    origin: z.strictObject({
      paper: z
        .strictObject({
          examBoardId: z.string(),
          examBoardName: z.string(),
          agency: z.string(),
          year: z.number().int(),
        })
        .nullable(),
      number: z.number().int().nullable(),
      source: contentSource,
      reviewedAt: instant.nullable(),
    }),
  }),
  z.strictObject({ type: z.literal('concept'), front: z.string() }),
]);

const backSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('question'),
    answerKey: z.string().nullable(),
    commentaryMd: z.string().nullable(),
    commentaryByAI: z.boolean(),
    lastAnswer: z
      .strictObject({
        answer: z.string().nullable(),
        correct: z.boolean().nullable(),
        confidence: z.enum(CONFIDENCE_LEVELS).nullable(),
        answeredAt: instant,
      })
      .nullable(),
  }),
  z.strictObject({ type: z.literal('concept'), text: z.string() }),
]);

export const offlineSnapshotSchema = z.strictObject({
  version: z.literal(OFFLINE_SNAPSHOT_VERSION),
  userId: z.uuid(),
  generatedAt: isoInstant,
  settings: z.strictObject({
    desiredRetention: z.number().min(0.7).max(0.99),
    newCardsPerDay: z.number().int().min(0),
    examDate: z.string().regex(ISO_DATE).nullable(),
  }),
  todayNewLogs: z.array(z.strictObject({ reviewedAt: isoInstant })),
  cards: z.array(z.strictObject({ card: cardSchema, front: frontSchema, back: backSchema })),
}) satisfies z.ZodType<OfflineSnapshot, unknown>;

export function serializeStoredCard(card: StoredCard): SerializedStoredCard {
  return {
    ...card,
    createdAt: card.createdAt.toISOString(),
    fsrs: {
      ...card.fsrs,
      due: card.fsrs.due.toISOString(),
      lastReview: card.fsrs.lastReview?.toISOString() ?? null,
    },
  };
}

export function deserializeStoredCard(card: SerializedStoredCard): StoredCard {
  return {
    ...card,
    createdAt: new Date(card.createdAt),
    fsrs: {
      ...card.fsrs,
      due: new Date(card.fsrs.due),
      lastReview: card.fsrs.lastReview === null ? null : new Date(card.fsrs.lastReview),
    },
  };
}
