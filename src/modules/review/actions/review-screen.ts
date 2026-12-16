import type { CardContent, LastAnswer, QuestionCardContent } from '../data/review-repository';
import {
  previewIntervals,
  type FsrsSettings,
  type QueueItemKind,
  type Rating,
  type StoredCard,
} from '../domain';

// Pure screen assembly shared by /review and the offline shell, which runs it in the browser:
// nothing here may reach the database or the server.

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

export function toReviewFront(content: CardContent): ReviewFront {
  if (content.type === 'concept') return { type: 'concept', front: content.front };
  const { id, format, baseText, statement, options, paper, number, source, reviewedAt } = content;
  return {
    type: 'question',
    question: { id, format, baseText, statement, options },
    origin: { paper, number, source, reviewedAt },
  };
}

/** `lastAnswer` is ignored for a concept card. */
export function toReviewBack(content: CardContent, lastAnswer: LastAnswer | null): ReviewBack {
  if (content.type === 'concept') return { type: 'concept', text: content.back };
  return {
    type: 'question',
    answerKey: content.answerKey,
    commentaryMd: content.commentaryMd,
    commentaryByAI:
      content.commentarySource === 'ai_manual' || content.commentarySource === 'ai_api',
    lastAnswer,
  };
}

export function toRatingPanel(
  card: StoredCard,
  now: Date,
  settings: FsrsSettings,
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
