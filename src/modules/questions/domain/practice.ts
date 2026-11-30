import { calendarYear } from './calendar';
import {
  AI_CONTENT_SOURCES,
  type AgencyKind,
  type AnswerKeyStatus,
  type ContentSource,
} from './question-types';

export const PRACTICE_LAYERS = ['courts', 'all_agencies'] as const;
export type PracticeLayer = (typeof PRACTICE_LAYERS)[number];

export type PracticeFilter = {
  topicId: string;
  /** One or more; never empty after resolution. */
  examBoardIds: ReadonlyArray<string>;
  layer: PracticeLayer;
  /** null = use the topic window, if any. */
  sinceYear: number | null;
};
export type PracticeTopic = {
  id: string;
  category: 'specific' | 'general';
  courtOnly: boolean;
  recencyWindowYears: number | null;
};
export type PracticeCandidate = {
  questionId: string;
  examBoardId: string;
  source: ContentSource;
  annulled: boolean;
  reviewedAt: Date | null;
  outdatedAt: Date | null;
  createdAt: Date;
  paper: { year: number; agencyKind: AgencyKind; answerKeyStatus: AnswerKeyStatus } | null;
  topicIds: ReadonlyArray<string>;
  /** Current user only. */
  lastAnsweredAt: Date | null;
};

/** The single eligibility rule, shared by practice and coverage (SPEC-006 § 5.2, CA-28, CA-63). */
export function isEligibleContent(facts: {
  source: ContentSource;
  annulled: boolean;
  reviewed: boolean;
  outdated: boolean;
}): boolean {
  if (facts.annulled || facts.outdated) return false;
  const isAI = AI_CONTENT_SOURCES.some((source) => source === facts.source);
  return !isAI || facts.reviewed;
}

/** Paper year; without a paper, the year of createdAt in America/Sao_Paulo (CA-30). */
export function questionYear(candidate: Pick<PracticeCandidate, 'paper' | 'createdAt'>): number {
  return candidate.paper?.year ?? calendarYear(candidate.createdAt);
}

/** Annulled, outdated and unreviewed AI questions stay out; a preliminary answer key does not. */
export function isPracticeEligible(candidate: PracticeCandidate): boolean {
  return isEligibleContent({
    source: candidate.source,
    annulled: candidate.annulled,
    reviewed: candidate.reviewedAt !== null,
    outdated: candidate.outdatedAt !== null,
  });
}

function isCourtLayer(candidate: PracticeCandidate): boolean {
  return candidate.paper === null || candidate.paper.agencyKind === 'court';
}

/**
 * Eligibility, topic, boards, layer and recency (CA-28 to CA-30). Layer 2 adds other agencies only
 * for a technical topic that is not court_only; a general topic never reaches practice.
 */
export function filterPracticeCandidates(
  candidates: ReadonlyArray<PracticeCandidate>,
  filter: PracticeFilter,
  topic: PracticeTopic,
  now: Date,
): {
  candidates: ReadonlyArray<PracticeCandidate>;
  /** false when layer 2 was asked for a general or court_only topic, and on layer 1. */
  otherAgenciesApplied: boolean;
  effectiveSinceYear: number | null;
} {
  const otherAgenciesApplied =
    filter.layer === 'all_agencies' && topic.category === 'specific' && !topic.courtOnly;
  const effectiveSinceYear =
    filter.sinceYear ??
    (topic.recencyWindowYears === null ? null : calendarYear(now) - topic.recencyWindowYears + 1);

  if (topic.category !== 'specific' || topic.id !== filter.topicId) {
    return { candidates: [], otherAgenciesApplied, effectiveSinceYear };
  }

  const boards = new Set(filter.examBoardIds);
  const kept = candidates.filter(
    (candidate) =>
      isPracticeEligible(candidate) &&
      boards.has(candidate.examBoardId) &&
      candidate.topicIds.includes(filter.topicId) &&
      (otherAgenciesApplied || isCourtLayer(candidate)) &&
      (effectiveSinceYear === null || questionYear(candidate) >= effectiveSinceYear),
  );
  return { candidates: kept, otherAgenciesApplied, effectiveSinceYear };
}

function nextGroup(candidates: ReadonlyArray<PracticeCandidate>): ReadonlyArray<PracticeCandidate> {
  const neverAnswered = candidates.filter((candidate) => candidate.lastAnsweredAt === null);
  if (neverAnswered.length > 0) return neverAnswered;
  const oldest = Math.min(...candidates.map((candidate) => candidate.lastAnsweredAt!.getTime()));
  return candidates.filter((candidate) => candidate.lastAnsweredAt!.getTime() === oldest);
}

function pickIndex(random: () => number, size: number): number {
  return Math.min(size - 1, Math.floor(random() * size));
}

function pickWeightedBoard(
  boards: ReadonlyArray<{ id: string; weight: number }>,
  total: number,
  draw: number,
): string {
  const target = draw * total;
  let cumulative = 0;
  const positive = boards.filter((board) => board.weight > 0);
  for (const board of positive) {
    cumulative += board.weight;
    if (target < cumulative) return board.id;
  }
  return positive[positive.length - 1]!.id;
}

/**
 * Rule m (CA-31): never answered first, else the oldest answered (same instant). In the group, the
 * first random() picks the board, weighted by board priority (uniform when every weight is 0); the
 * second picks the question, uniform, among that board's questions sorted by id. Bands follow the
 * boards by weight descending, ties by id. No blocking window: a single eligible question comes back.
 */
export function pickNextQuestion(
  candidates: ReadonlyArray<PracticeCandidate>,
  boardWeights: ReadonlyMap<string, number>,
  random: () => number,
): PracticeCandidate | null {
  if (candidates.length === 0) return null;
  const group = nextGroup(candidates);

  const boards = [...new Set(group.map((candidate) => candidate.examBoardId))]
    .map((id) => ({ id, weight: Math.max(0, boardWeights.get(id) ?? 0) }))
    .sort((a, b) => b.weight - a.weight || Number(a.id > b.id) - Number(a.id < b.id));
  const total = boards.reduce((sum, board) => sum + board.weight, 0);

  const chosenBoard =
    total > 0
      ? pickWeightedBoard(boards, total, random())
      : boards[pickIndex(random, boards.length)]!.id;
  const questions = group
    .filter((candidate) => candidate.examBoardId === chosenBoard)
    .sort((a, b) => Number(a.questionId > b.questionId) - Number(a.questionId < b.questionId));
  return questions[pickIndex(random, questions.length)]!;
}

/**
 * Rule d (CA-32): with a target exam whose notice is published, only its board; otherwise every board
 * with board priority above 0 for the topic, or all boards when none has. `boardPriorities` must list
 * every exam board (0 included): its keys are the universe of boards. Always layer 1 and no year.
 */
export function resolveDefaultPracticeFilter(input: {
  topic: PracticeTopic;
  target: { examId: string; examBoardId: string; noticePublished: boolean } | null;
  boardPriorities: ReadonlyMap<string, number>;
}): PracticeFilter {
  const base = { topicId: input.topic.id, layer: 'courts' as const, sinceYear: null };
  if (input.target?.noticePublished) return { ...base, examBoardIds: [input.target.examBoardId] };

  const all = [...input.boardPriorities].sort(
    ([idA, a], [idB, b]) => b - a || Number(idA > idB) - Number(idA < idB),
  );
  const prioritized = all.filter(([, priority]) => priority > 0).map(([id]) => id);
  return { ...base, examBoardIds: prioritized.length > 0 ? prioritized : all.map(([id]) => id) };
}
