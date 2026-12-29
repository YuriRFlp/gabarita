import type {
  CatalogExam,
  Court,
  CourtDetail,
  ExamPositionWithProgram,
} from '../../src/modules/catalog/domain/index.ts';

export function makeCourt(overrides: Partial<Court> = {}): Court {
  return {
    id: 'trt3',
    acronym: 'TRT-3',
    name: 'Tribunal Regional do Trabalho da 3ª Região',
    sphere: 'federal',
    branch: 'labor',
    judicialRegion: 3,
    macroRegion: 'southeast',
    seatState: 'MG',
    seatCity: 'Belo Horizonte',
    states: ['MG'],
    national: false,
    verifiedAt: '2026-12-02',
    ...overrides,
  };
}

export function makeCatalogExam(overrides: Partial<CatalogExam> = {}): CatalogExam {
  return {
    id: 'trt3',
    courtIds: ['trt3'],
    year: 2022,
    examBoardName: 'Fumarc',
    status: 'result_published',
    noticeUrl: 'https://www.example.com/edital.pdf',
    sourceUrl: 'https://www.example.com/concursos',
    verifiedAt: '2026-12-28',
    revision: 1,
    ...overrides,
  };
}

export function makeExamPosition(
  overrides: Partial<ExamPositionWithProgram> = {},
): ExamPositionWithProgram {
  return {
    id: 'trt3__analyst_it',
    examId: 'trt3',
    position: {
      id: 'analyst_it',
      level: 'analyst',
      specialty: 'Tecnologia da Informação',
      family: 'general_it',
    },
    noticeTitle: 'Analista Judiciário – Tecnologia da Informação',
    initialSalary: { amount: 13994.78, year: 2022 },
    examDate: '2022-10-23',
    examShift: 'morning',
    program: { kind: 'own_notice', covered: 15, partial: 6 },
    ...overrides,
  };
}

/** The TRT-3 with its 2022 exam and the next edition, still without year or board. */
export function makeCourtEntry(overrides: Partial<CourtDetail> = {}): CourtDetail {
  return {
    court: makeCourt(),
    exams: [
      makeCatalogExam({
        id: 'trt3_2',
        year: null,
        examBoardName: null,
        status: 'expected',
        noticeUrl: null,
      }),
      makeCatalogExam(),
    ],
    positions: [
      makeExamPosition(),
      makeExamPosition({
        id: 'trt3_2__analyst_it',
        examId: 'trt3_2',
        initialSalary: null,
        examDate: null,
        examShift: null,
        program: {
          kind: 'previous_notice',
          fromExamPositionId: 'trt3__analyst_it',
          fromYear: 2022,
          covered: 15,
          partial: 6,
        },
      }),
    ],
    ...overrides,
  };
}

/** A court with no exam in the catalog: "sem edital de TI conhecido". */
export function makeCourtWithoutExam(overrides: Partial<Court> = {}): CourtDetail {
  return {
    court: makeCourt({
      id: 'tjac',
      acronym: 'TJAC',
      name: 'Tribunal de Justiça do Acre',
      sphere: 'state',
      branch: 'state',
      judicialRegion: null,
      macroRegion: 'north',
      seatState: 'AC',
      seatCity: 'Rio Branco',
      states: ['AC'],
      ...overrides,
    }),
    exams: [],
    positions: [],
  };
}
