import { computeTopicPriority, type TopicPriorityInputs } from '@/modules/topics/domain';
import { isEligibleContent, type PracticeTopic } from './practice';
import type { AgencyKind, ContentSource } from './question-types';

/** Rule k: 30 eligible layer-1 questions per topic × board, overridable by ?target= (1 to 500). */
export const DEFAULT_COVERAGE_TARGET = 30;
export const MAX_COVERAGE_TARGET = 500;

/** One row of v_question_coverage. */
export type CoverageRow = {
  topicId: string;
  examBoardId: string;
  /** null for questions without a paper (generated). */
  agencyKind: AgencyKind | null;
  source: ContentSource;
  annulled: boolean;
  reviewed: boolean;
  outdated: boolean;
  questionCount: number;
};
export type CoverageCell = {
  topicId: string;
  examBoardId: string;
  courts: number;
  otherAgencies: number;
  boardPriority: number;
  gap: boolean;
};
export type Coverage = {
  /** Boards with an active exam of effective weight > 0, by summed weight descending, then id. */
  examBoardIds: ReadonlyArray<string>;
  /** Technical topics by topic priority descending (input order on ties) × examBoardIds. */
  cells: ReadonlyArray<CoverageCell>;
  /** Sorted by boardPriority descending. */
  gaps: ReadonlyArray<CoverageCell>;
  /** Eligible question × technical topic pairs: a question with two topics counts twice. */
  totalEligible: number;
};

/** Σ effective weight × incidence over the active exams of the board (0..1) (CA-41). */
export function computeBoardPriority(
  topicId: string,
  examBoardId: string,
  inputs: TopicPriorityInputs,
): number {
  const boardExams = inputs.exams.filter((exam) => exam.examBoardId === examBoardId);
  return computeTopicPriority(topicId, boardExams, inputs.incidences).priority;
}

function coverageBoards(inputs: TopicPriorityInputs): string[] {
  const weights = new Map<string, number>();
  for (const exam of inputs.exams) {
    if (!exam.active || exam.targetWeight <= 0) continue;
    weights.set(exam.examBoardId, (weights.get(exam.examBoardId) ?? 0) + exam.targetWeight);
  }
  return [...weights]
    .sort(([idA, a], [idB, b]) => b - a || Number(idA > idB) - Number(idA < idB))
    .map(([id]) => id);
}

/**
 * Eligible questions (same rule as practice, no year cut) per technical topic × board, split into
 * layer 1 (courts and generated) and the layer-2 increment; a gap is a pair with board priority > 0
 * and layer 1 below the target (CA-40, CA-41, CA-64). External results never count.
 */
export function buildCoverage(
  rows: ReadonlyArray<CoverageRow>,
  topics: ReadonlyArray<PracticeTopic>,
  inputs: TopicPriorityInputs,
  coverageTarget: number,
): Coverage {
  const technical = topics
    .filter((topic) => topic.category === 'specific')
    .map((topic) => ({
      topic,
      priority: computeTopicPriority(topic.id, inputs.exams, inputs.incidences).priority,
    }))
    .sort((a, b) => b.priority - a.priority)
    .map(({ topic }) => topic);
  const technicalIds = new Set(technical.map((topic) => topic.id));
  const examBoardIds = coverageBoards(inputs);

  const counts = new Map<string, { courts: number; otherAgencies: number }>();
  let totalEligible = 0;
  for (const row of rows) {
    if (!technicalIds.has(row.topicId) || !isEligibleContent(row)) continue;
    totalEligible += row.questionCount;
    const key = `${row.topicId}|${row.examBoardId}`;
    const count = counts.get(key) ?? { courts: 0, otherAgencies: 0 };
    if (row.agencyKind === 'other') count.otherAgencies += row.questionCount;
    else count.courts += row.questionCount;
    counts.set(key, count);
  }

  const cells = technical.flatMap((topic) =>
    examBoardIds.map((examBoardId): CoverageCell => {
      const count = counts.get(`${topic.id}|${examBoardId}`) ?? { courts: 0, otherAgencies: 0 };
      const boardPriority = computeBoardPriority(topic.id, examBoardId, inputs);
      return {
        topicId: topic.id,
        examBoardId,
        ...count,
        boardPriority,
        gap: boardPriority > 0 && count.courts < coverageTarget,
      };
    }),
  );
  const gaps = cells.filter((cell) => cell.gap).sort((a, b) => b.boardPriority - a.boardPriority);
  return { examBoardIds, cells, gaps, totalEligible };
}
