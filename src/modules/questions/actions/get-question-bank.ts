import { getPriorityInputs } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import {
  readCoverageRows,
  readPapers,
  readQuestionFacts,
  type PaperSummary,
} from '../data/questions-repository';
import { readExamBoards, type LoadResult } from '../data/reference-catalog';
import { buildCoverage, isEligibleContent, type CoverageCell, type VolumeSummary } from '../domain';
import { boardName } from './display';
import { readVolume } from './get-external-results';
import { INVALID_COVERAGE_TARGET_MESSAGE, parseCoverageTarget } from './question-bank-query-schema';
import { paperDetailRoute } from './routes';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type CoverageGap = CoverageCell & {
  topicName: string;
  examBoardName: string;
};

export type QuestionBank = {
  coverageTarget: number;
  /** Set when ?target= was invalid and the default 30 applies (CA-41). */
  warning: string | null;
  totals: {
    /** Distinct eligible questions (a question with two topics counts once, CA-42). */
    eligibleQuestions: number;
    /** Every stored question, eligible or not; 0 = "O banco ainda está vazio". */
    storedQuestions: number;
    papers: number;
  };
  volume: VolumeSummary;
  coverage: {
    examBoards: ReadonlyArray<{ id: string; name: string }>;
    /** Technical topics by priority; cells follow examBoards. */
    rows: ReadonlyArray<{ topicId: string; topicName: string; cells: ReadonlyArray<CoverageCell> }>;
    /** By board priority, descending; the page shows the first 10 (§ 5.4). */
    gaps: ReadonlyArray<CoverageGap>;
  };
  papers: ReadonlyArray<PaperSummary & { examBoardName: string; href: string }>;
};

/** /questions (CA-40 to CA-42, CA-58, CA-64). */
export async function getQuestionBank(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
  now: Date,
): Promise<LoadResult<QuestionBank>> {
  const target = parseCoverageTarget(searchParams.target);
  const [inputs, boards, rows, facts, papers, volume] = await Promise.all([
    getPriorityInputs(client, userId),
    readExamBoards(client),
    readCoverageRows(client),
    readQuestionFacts(client),
    readPapers(client),
    readVolume(client, userId, now),
  ]);
  if (!inputs.ok) return inputs;
  if (!boards.ok) return boards;
  if (!rows.ok) return rows;
  if (!facts.ok) return facts;
  if (!papers.ok) return papers;
  if (!volume.ok) return volume;

  const names = new Map(boards.value.map((board) => [board.id, board.name]));
  const topicNames = new Map(inputs.value.topics.map((topic) => [topic.id, topic.name]));
  const coverage = buildCoverage(rows.value, inputs.value.topics, inputs.value, target.target);

  const byTopic = new Map<string, CoverageCell[]>();
  for (const cell of coverage.cells) {
    const cells = byTopic.get(cell.topicId) ?? [];
    cells.push(cell);
    byTopic.set(cell.topicId, cells);
  }

  return {
    ok: true,
    value: {
      coverageTarget: target.target,
      warning: target.invalid ? INVALID_COVERAGE_TARGET_MESSAGE : null,
      totals: {
        eligibleQuestions: facts.value.filter(isEligibleContent).length,
        storedQuestions: facts.value.length,
        papers: papers.value.length,
      },
      volume: volume.value,
      coverage: {
        examBoards: coverage.examBoardIds.map((id) => ({ id, name: boardName(names, id) })),
        rows: [...byTopic].map(([topicId, cells]) => ({
          topicId,
          topicName: topicNames.get(topicId) ?? topicId,
          cells,
        })),
        gaps: coverage.gaps.map((gap) => ({
          ...gap,
          topicName: topicNames.get(gap.topicId) ?? gap.topicId,
          examBoardName: boardName(names, gap.examBoardId),
        })),
      },
      papers: papers.value.map((paper) => ({
        ...paper,
        examBoardName: boardName(names, paper.examBoardId),
        href: paperDetailRoute(paper.id),
      })),
    },
  };
}
