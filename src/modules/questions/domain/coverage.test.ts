import type { BoardExam, TopicPriorityInputs } from '@/modules/topics/domain';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COVERAGE_TARGET,
  buildCoverage,
  computeBoardPriority,
  type CoverageRow,
} from './coverage';
import type { PracticeTopic } from './practice';

function exam(overrides: Partial<BoardExam> & Pick<BoardExam, 'id' | 'examBoardId'>): BoardExam {
  return {
    court: overrides.id.toUpperCase(),
    year: 2024,
    examBoardName: overrides.examBoardId.toUpperCase(),
    targetWeight: 0.2,
    active: true,
    ...overrides,
  };
}

const INPUTS: TopicPriorityInputs = {
  exams: [
    exam({ id: 'trt98', examBoardId: 'fcc', targetWeight: 0.4 }),
    exam({ id: 'trt97', examBoardId: 'fcc', targetWeight: 0.2 }),
    exam({ id: 'trf96', examBoardId: 'cebraspe', targetWeight: 0.3 }),
    exam({ id: 'tj95', examBoardId: 'vunesp', targetWeight: 0 }),
    exam({ id: 'tj94', examBoardId: 'ibfc', targetWeight: 0.1, active: false }),
    exam({ id: 'tj93', examBoardId: 'fgv', targetWeight: 0.1 }),
  ],
  incidences: [
    { examId: 'trt98', topicId: 'banco_dados', value: 1 },
    { examId: 'trt97', topicId: 'banco_dados', value: 0.5 },
    { examId: 'trf96', topicId: 'banco_dados', value: 1 },
    { examId: 'trf96', topicId: 'redes', value: 0.5 },
    { examId: 'tj94', topicId: 'redes', value: 1 },
  ],
};

const TOPICS: PracticeTopic[] = [
  { id: 'redes', category: 'specific', courtOnly: false, recencyWindowYears: null },
  { id: 'banco_dados', category: 'specific', courtOnly: false, recencyWindowYears: null },
  { id: 'portugues', category: 'general', courtOnly: false, recencyWindowYears: null },
];

function row(overrides: Partial<CoverageRow>): CoverageRow {
  return {
    topicId: 'banco_dados',
    examBoardId: 'fcc',
    agencyKind: 'court',
    source: 'past_paper',
    annulled: false,
    reviewed: false,
    outdated: false,
    questionCount: 1,
    ...overrides,
  };
}

function cell(coverage: ReturnType<typeof buildCoverage>, topicId: string, examBoardId: string) {
  return coverage.cells.find((c) => c.topicId === topicId && c.examBoardId === examBoardId);
}

describe('computeBoardPriority — CA-41', () => {
  it('sums effective weight × incidence over the active exams of the board', () => {
    expect(computeBoardPriority('banco_dados', 'fcc', INPUTS)).toBeCloseTo(0.5);
    expect(computeBoardPriority('redes', 'cebraspe', INPUTS)).toBeCloseTo(0.15);
  });

  it('ignores inactive exams and boards without incidence', () => {
    expect(computeBoardPriority('redes', 'ibfc', INPUTS)).toBe(0);
    expect(computeBoardPriority('redes', 'fcc', INPUTS)).toBe(0);
  });
});

describe('buildCoverage — CA-40', () => {
  it('has the boards with an active exam of weight above 0 as columns, by weight', () => {
    expect(buildCoverage([], TOPICS, INPUTS, 30).examBoardIds).toEqual(['fcc', 'cebraspe', 'fgv']);
  });

  it('has only technical topics as rows, by topic priority', () => {
    const topics = [...new Set(buildCoverage([], TOPICS, INPUTS, 30).cells.map((c) => c.topicId))];
    expect(topics).toEqual(['banco_dados', 'redes']);
  });

  it('splits layer 1 (courts and generated) from the layer-2 increment', () => {
    const coverage = buildCoverage(
      [
        row({ questionCount: 4 }),
        row({ agencyKind: null, source: 'ai_manual', reviewed: true, questionCount: 2 }),
        row({ agencyKind: 'other', questionCount: 3 }),
      ],
      TOPICS,
      INPUTS,
      30,
    );
    expect(cell(coverage, 'banco_dados', 'fcc')).toMatchObject({ courts: 6, otherAgencies: 3 });
    expect(coverage.totalEligible).toBe(9);
  });

  it('counts a question with two topics in both', () => {
    const coverage = buildCoverage(
      [row({ topicId: 'banco_dados' }), row({ topicId: 'redes' })],
      TOPICS,
      INPUTS,
      30,
    );
    expect(cell(coverage, 'banco_dados', 'fcc')?.courts).toBe(1);
    expect(cell(coverage, 'redes', 'fcc')?.courts).toBe(1);
  });

  it('counts only eligible questions: no annulled, no unreviewed AI (CA-26), no general topic', () => {
    const coverage = buildCoverage(
      [
        row({ annulled: true, questionCount: 5 }),
        row({ source: 'ai_manual', agencyKind: null, questionCount: 5 }),
        row({ topicId: 'portugues', questionCount: 5 }),
      ],
      TOPICS,
      INPUTS,
      30,
    );
    expect(cell(coverage, 'banco_dados', 'fcc')?.courts).toBe(0);
    expect(coverage.totalEligible).toBe(0);
  });
});

describe('buildCoverage — CA-64: outdated questions', () => {
  it('does not count outdated questions', () => {
    const coverage = buildCoverage([row({ outdated: true, questionCount: 7 })], TOPICS, INPUTS, 30);
    expect(cell(coverage, 'banco_dados', 'fcc')).toMatchObject({ courts: 0, otherAgencies: 0 });
  });
});

describe('buildCoverage — CA-41: gaps', () => {
  it('is a gap with 29 questions and not with 30 (exact limit)', () => {
    const at29 = buildCoverage(
      [row({ questionCount: 29 })],
      TOPICS,
      INPUTS,
      DEFAULT_COVERAGE_TARGET,
    );
    const at30 = buildCoverage(
      [row({ questionCount: 30 })],
      TOPICS,
      INPUTS,
      DEFAULT_COVERAGE_TARGET,
    );
    expect(cell(at29, 'banco_dados', 'fcc')?.gap).toBe(true);
    expect(cell(at30, 'banco_dados', 'fcc')?.gap).toBe(false);
  });

  it('only counts layer 1 toward the target', () => {
    const coverage = buildCoverage(
      [row({ questionCount: 20 }), row({ agencyKind: 'other', questionCount: 20 })],
      TOPICS,
      INPUTS,
      30,
    );
    expect(cell(coverage, 'banco_dados', 'fcc')?.gap).toBe(true);
  });

  it('is never a gap when the board priority is 0', () => {
    const coverage = buildCoverage([], TOPICS, INPUTS, 30);
    expect(cell(coverage, 'redes', 'fcc')).toMatchObject({ boardPriority: 0, gap: false });
    expect(cell(coverage, 'banco_dados', 'fgv')?.gap).toBe(false);
  });

  it('lists the gaps by board priority, descending', () => {
    const coverage = buildCoverage([], TOPICS, INPUTS, 30);
    expect(coverage.gaps.map((gap) => `${gap.topicId}×${gap.examBoardId}`)).toEqual([
      'banco_dados×fcc',
      'banco_dados×cebraspe',
      'redes×cebraspe',
    ]);
  });

  it('follows the target parameter', () => {
    const coverage = buildCoverage([row({ questionCount: 5 })], TOPICS, INPUTS, 5);
    expect(cell(coverage, 'banco_dados', 'fcc')?.gap).toBe(false);
  });
});
