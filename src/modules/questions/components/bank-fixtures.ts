import type { PaperDetail, PaperDetailQuestion } from '../actions/get-paper-detail';
import type { CoverageGap, QuestionBank } from '../actions/get-question-bank';

type Cell = QuestionBank['coverage']['rows'][number]['cells'][number];
type PaperRow = QuestionBank['papers'][number];

export function coverageCell(changes: Partial<Cell> = {}): Cell {
  return {
    topicId: 'bd',
    examBoardId: 'fcc',
    courts: 40,
    otherAgencies: 0,
    boardPriority: 1,
    gap: false,
    ...changes,
  };
}

export function coverageGap(changes: Partial<CoverageGap> = {}): CoverageGap {
  return {
    ...coverageCell({ courts: 12, gap: true }),
    topicName: 'Banco de dados',
    examBoardName: 'FCC',
    ...changes,
  };
}

export function paperRow(changes: Partial<PaperRow> = {}): PaperRow {
  return {
    id: 'p-1',
    examBoardId: 'fcc',
    agency: 'TRT-99',
    agencyKind: 'court',
    year: 2024,
    position: 'Analista Judiciário - TI',
    examId: null,
    sourceUrl: null,
    answerKeyStatus: 'final',
    createdAt: new Date('2026-03-09T15:00:00Z'),
    questionCount: 60,
    annulledCount: 2,
    outdatedCount: 1,
    examBoardName: 'FCC',
    href: '/questions/papers/p-1',
    ...changes,
  };
}

export function questionBank(changes: Partial<QuestionBank> = {}): QuestionBank {
  return {
    coverageTarget: 30,
    warning: null,
    totals: { eligibleQuestions: 120, storedQuestions: 130, papers: 2 },
    volume: {
      last7Days: { inApp: 4, external: 20, total: 24 },
      last30Days: { inApp: 10, external: 50, total: 60 },
    },
    coverage: {
      examBoards: [
        { id: 'fcc', name: 'FCC' },
        { id: 'cesp', name: 'Cebraspe' },
      ],
      rows: [
        {
          topicId: 'bd',
          topicName: 'Banco de dados',
          cells: [
            coverageCell({ courts: 40, otherAgencies: 5 }),
            coverageCell({ examBoardId: 'cesp', courts: 12, gap: true }),
          ],
        },
      ],
      gaps: [coverageGap({ examBoardId: 'cesp', examBoardName: 'Cebraspe' })],
    },
    papers: [paperRow(), paperRow({ id: 'p-2', href: '/questions/papers/p-2' })],
    ...changes,
  };
}

export function paperQuestion(changes: Partial<PaperDetailQuestion> = {}): PaperDetailQuestion {
  return {
    id: 'q-1',
    number: 1,
    excerpt: 'Sobre normalização de tabelas, assinale a alternativa correta.',
    annulled: false,
    outdated: null,
    ...changes,
  };
}

export function paperDetail(changes: Partial<PaperDetail> = {}): PaperDetail {
  return {
    paper: {
      id: 'p-1',
      examBoardId: 'fcc',
      agency: 'TRT-99',
      agencyKind: 'court',
      year: 2024,
      position: 'Analista Judiciário - TI',
      examId: null,
      sourceUrl: null,
      answerKeyStatus: 'final',
      createdAt: new Date('2026-03-09T15:00:00Z'),
      examBoardName: 'FCC',
    },
    totals: { questions: 60, annulled: 2, outdated: 1 },
    questions: [paperQuestion()],
    ...changes,
  };
}
