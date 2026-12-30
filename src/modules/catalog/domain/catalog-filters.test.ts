import { describe, expect, it } from 'vitest';
import {
  makeCatalogExam,
  makeCourt,
  makeCourtEntry,
  makeCourtWithoutExam,
  makeExamPosition,
} from '#factories/catalog';
import {
  filterCatalog,
  highlightedExam,
  sortExams,
  sortPositions,
  type CatalogFilters,
} from './catalog-filters.ts';

const technician = makeExamPosition({
  id: 'trt15__technician_it',
  examId: 'trt15',
  position: {
    id: 'technician_it',
    level: 'technician',
    specialty: 'Tecnologia da Informação',
    family: 'general_it',
  },
});

const ENTRIES = [
  makeCourtWithoutExam(),
  makeCourtEntry({
    court: makeCourt({ id: 'trt15', acronym: 'TRT-15', seatState: 'SP', states: ['SP'] }),
    exams: [makeCatalogExam({ id: 'trt15', year: 2027, status: 'notice_published' })],
    positions: [technician],
  }),
  makeCourtEntry({
    court: makeCourt({ id: 'trt2', acronym: 'TRT-2', seatState: 'SP', states: ['SP'] }),
  }),
  makeCourtEntry(),
  makeCourtWithoutExam({
    id: 'stj',
    acronym: 'STJ',
    branch: 'superior',
    seatState: 'DF',
    states: [],
    national: true,
  }),
];

const acronyms = (filters: CatalogFilters) =>
  filterCatalog(ENTRIES, filters).map(({ court }) => court.acronym);

describe('SPEC-008 CA-4 — catalog filters', () => {
  it('without filters, sorts by branch and then by acronym in numeric order', () => {
    expect(acronyms({})).toEqual(['STJ', 'TRT-2', 'TRT-3', 'TRT-15', 'TJAC']);
  });

  it.each<[string, CatalogFilters, string[]]>([
    ['branch', { branch: 'state' }, ['TJAC']],
    ['state, with the national courts', { state: 'MG' }, ['STJ', 'TRT-3']],
    ['level', { level: 'technician' }, ['TRT-15']],
    ['status of any exam', { status: 'notice_published' }, ['TRT-15']],
    ['status of an older exam', { status: 'result_published' }, ['TRT-2', 'TRT-3']],
    ['all together', { branch: 'labor', state: 'SP', level: 'analyst' }, ['TRT-2']],
    ['nothing in common', { branch: 'state', state: 'MG' }, []],
  ])('filters by %s', (_label, filters, expected) => {
    expect(acronyms(filters)).toEqual(expected);
  });
});

describe('SPEC-008 CA-18 — order of the exams of a court', () => {
  it('puts the exams without year first, then the newest', () => {
    const exams = [
      makeCatalogExam({ id: 'a', year: 2022 }),
      makeCatalogExam({ id: 'a_2', year: null }),
      makeCatalogExam({ id: 'a_10', year: null }),
      makeCatalogExam({ id: 'a_3', year: 2025 }),
    ];
    expect(sortExams(exams).map(({ id }) => id)).toEqual(['a_10', 'a_2', 'a_3', 'a']);
  });
});

describe('SPEC-008 CA-17 — the exam shown for a court', () => {
  const exams = [
    makeCatalogExam({ id: 'a', year: 2018, status: 'result_published' }),
    makeCatalogExam({ id: 'a_2', year: 2022, status: 'result_published' }),
    makeCatalogExam({ id: 'a_3', year: null, status: 'expected' }),
  ];

  it.each<[string, CatalogFilters, string | undefined]>([
    ['the newest without a status filter', { branch: 'labor' }, 'a_3'],
    ['the newest with the chosen status', { status: 'result_published' }, 'a_2'],
    ['none when no exam has the status', { status: 'authorized' }, undefined],
  ])('is %s', (_label, filters, expected) => {
    expect(highlightedExam(exams, filters)?.id).toBe(expected);
  });
});

describe('SPEC-008 CA-18 — order of the positions of an exam', () => {
  it('puts technicians first, then sorts by specialty', () => {
    const analyst = (id: string, specialty: string) =>
      makeExamPosition({
        id,
        position: { id, level: 'analyst', specialty, family: 'general_it' },
      });
    const positions = [analyst('b', 'Suporte'), analyst('a', 'Análise de Sistemas'), technician];
    expect(sortPositions(positions).map(({ id }) => id)).toEqual([
      'trt15__technician_it',
      'a',
      'b',
    ]);
  });
});
