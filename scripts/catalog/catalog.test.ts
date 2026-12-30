import { describe, expect, it } from 'vitest';
import type { ExamEntry } from './catalog-schema.ts';
import {
  CatalogError,
  parseCatalog,
  parseJsonFile,
  readCatalogFiles,
  type CatalogFiles,
} from './load-catalog.ts';

const EXAM = 'data/catalog/exams/trt3.json';
const NEXT = 'data/catalog/exams/trt3_2.json';
const COURTS = 'data/catalog/courts.json';
const TOPICS = 'data/taxonomy/topics.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fixtures break the shape on purpose
type Files = Record<string, any>;

const pristine = readCatalogFiles();

/** The next edition of the TRT-3: expected, no board, no year, program of the previous notice. */
function nextEdition(overrides: Partial<ExamEntry> = {}): ExamEntry {
  return {
    id: 'trt3_2',
    revision: 1,
    courts: ['trt3'],
    year: null,
    exam_board: null,
    status: 'expected',
    notice_url: null,
    source_url: 'https://www.example.com/concursos',
    verified_at: '2026-12-28',
    positions: [
      {
        id: 'trt3_2__analyst_it',
        position: 'analyst_it',
        notice_title: 'Analista Judiciário – Tecnologia da Informação',
        initial_salary: null,
        exam_date: null,
        exam_shift: null,
        duration_min: null,
        objective: null,
        essay: null,
        incidence_basis: { from: 'trt3__analyst_it' },
      },
    ],
    notes: [],
    ...overrides,
  };
}

function issuesOf(change: (files: Files) => void) {
  const files = structuredClone(pristine) as Files;
  change(files);
  try {
    parseCatalog(files as CatalogFiles);
    return [];
  } catch (error) {
    if (error instanceof CatalogError) return error.issues;
    throw error;
  }
}

const position = (files: Files, file = EXAM) => files[file].positions[0];

describe('SPEC-008 CA-6 — the versioned catalog', () => {
  const catalog = parseCatalog(pristine);

  it('is valid, with the 14 exams of batch 0, their 13 next editions and the 38 topics', () => {
    expect(catalog.exams).toHaveLength(27);
    expect(catalog.topics).toHaveLength(38);
    expect(Object.keys(catalog.legacyExams)).toHaveLength(14);
  });

  it('has a next edition based on the previous notice, except where the exam is still ahead (P-1)', () => {
    const exams = catalog.exams.map(({ exam }) => exam);
    const editions = exams.filter((exam) => !(exam.id in catalog.legacyExams));

    expect(editions.map((exam) => exam.id).sort()).toEqual(
      Object.keys(catalog.legacyExams)
        .filter((id) => id !== 'trt4')
        .map((id) => `${id}_2`)
        .sort(),
    );
    for (const edition of editions) {
      const previous = exams.find((exam) => `${exam.id}_2` === edition.id);
      expect(edition.positions.map((position) => position.incidence_basis?.from)).toEqual(
        previous?.positions.map((position) => position.id),
      );
    }
  });

  it('keeps the legacy weights adding up to 1', () => {
    const units = Object.values(catalog.legacyExams).map((exam) =>
      Math.round(exam.target_weight * 1000),
    );
    expect(units.reduce((sum, unit) => sum + unit, 0)).toBe(1000);
  });

  it('accepts an expected exam without board, year or notice', () => {
    expect(issuesOf((files) => (files[NEXT] = nextEdition()))).toEqual([]);
  });
});

describe('SPEC-008 CA-6 — invalid files are refused, naming the file and the field', () => {
  it.each<[string, (files: Files) => void, string, string]>([
    ['no source_url', (f) => delete f[EXAM].source_url, EXAM, 'source_url'],
    ['no verified_at', (f) => delete f[EXAM].verified_at, EXAM, 'verified_at'],
    [
      'verified_at in another format',
      (f) => (f[EXAM].verified_at = '28/12/2026'),
      EXAM,
      'verified_at',
    ],
    [
      'verified_at on a day that does not exist',
      (f) => (f[EXAM].verified_at = '2026-02-30'),
      EXAM,
      'verified_at',
    ],
    [
      'board_defined without a board',
      (f) => (f[NEXT] = nextEdition({ status: 'board_defined', year: 2027 })),
      NEXT,
      'exam_board',
    ],
    [
      'authorized without a year',
      (f) => (f[NEXT] = nextEdition({ status: 'authorized' })),
      NEXT,
      'year',
    ],
    [
      'notice_url before notice_published',
      (f) => (f[NEXT] = nextEdition({ notice_url: 'https://www.example.com/edital.pdf' })),
      NEXT,
      'notice_url',
    ],
    ['notice_published without notice_url', (f) => (f[EXAM].notice_url = null), EXAM, 'notice_url'],
    ['a link that is not http', (f) => (f[EXAM].source_url = 'javascript:x'), EXAM, 'source_url'],
    [
      'a file name different from the id',
      (f) => (f['data/catalog/exams/outro.json'] = nextEdition()),
      'data/catalog/exams/outro.json',
      'id',
    ],
    [
      'two courts with the same id',
      (f) => f[COURTS].push({ ...f[COURTS][0], acronym: 'X1', name: 'Outro nome' }),
      COURTS,
      'id',
    ],
    [
      'two courts with the same acronym',
      (f) => (f[COURTS][1].acronym = f[COURTS][0].acronym),
      COURTS,
      'acronym',
    ],
    [
      'two courts with the same name',
      (f) => (f[COURTS][1].name = f[COURTS][0].name),
      COURTS,
      'name',
    ],
    [
      'two positions with the same id',
      (f) =>
        f['data/catalog/positions.json'].push({
          ...f['data/catalog/positions.json'][0],
          specialty: 'Outra',
        }),
      'data/catalog/positions.json',
      'id',
    ],
    ['an unknown court', (f) => (f[EXAM].courts = ['trt3', 'nenhum']), EXAM, 'courts.1'],
    ['an unknown board', (f) => (f[EXAM].exam_board = 'nenhuma'), EXAM, 'exam_board'],
    [
      'an unknown position',
      (f) => (position(f).position = 'nenhum'),
      EXAM,
      'trt3__analyst_it.position',
    ],
    [
      'an unknown rubric',
      (f) => (position(f).essay.rubric = 'nenhuma'),
      EXAM,
      'trt3__analyst_it.essay.rubric',
    ],
    [
      'a rubric of another board',
      (f) => (position(f).essay.rubric = 'fcc_redacao'),
      EXAM,
      'trt3__analyst_it.essay.rubric',
    ],
    [
      'a court without exam and without the mark',
      (f) => f[COURTS].push({ ...f[COURTS][0], id: 'tjac', acronym: 'TJAC', name: 'TJ do Acre' }),
      COURTS,
      'tjac.it_notice',
    ],
    [
      'a court with an exam and the mark',
      (f) => (f[COURTS][0].it_notice = 'none_known'),
      COURTS,
      'trf2.it_notice',
    ],
    [
      'a salary without its year',
      (f) => delete position(f).initial_salary.year,
      EXAM,
      'positions.0.initial_salary.year',
    ],
    [
      'a salary year without the amount',
      (f) => delete position(f).initial_salary.amount,
      EXAM,
      'positions.0.initial_salary.amount',
    ],
    ...[1e9, 0.001, 12.3456].map((amount): [string, (files: Files) => void, string, string] => [
      `a salary of ${amount}, which the column cannot hold`,
      (f) => (position(f).initial_salary.amount = amount),
      EXAM,
      'positions.0.initial_salary.amount',
    ]),
    [
      'a salary year out of range',
      (f) => (position(f).initial_salary.year = 99999),
      EXAM,
      'positions.0.initial_salary.year',
    ],
    ['a year out of range', (f) => (f[EXAM].year = 99999), EXAM, 'year'],
    ['a revision out of range', (f) => (f[EXAM].revision = 40000), EXAM, 'revision'],
    [
      'an essay that leaves the rubric out',
      (f) => delete position(f).essay.rubric,
      EXAM,
      'positions.0.essay.rubric',
    ],
    [
      'an essay without a type',
      (f) => delete position(f).essay.type,
      EXAM,
      'positions.0.essay.type',
    ],
    [
      'a rubric that no position uses',
      (f) => (position(f).essay.rubric = null),
      'data/catalog/rubrics.json',
      'fumarc_redacao',
    ],
    ['an unknown state', (f) => (f[COURTS][0].states = ['RJ', 'XX']), COURTS, '0.states.1'],
    ['a repeated state', (f) => (f[COURTS][0].states = ['RJ', 'RJ']), COURTS, 'trf2.states'],
    [
      'a seat outside the states',
      (f) => (f[COURTS][0].seat_state = 'SP'),
      COURTS,
      'trf2.seat_state',
    ],
    ['an unknown field', (f) => (f[EXAM].sourceUrl = 'x'), EXAM, '(raiz)'],
  ])('%s', (_label, change, file, path) => {
    expect(issuesOf(change).map((issue) => [issue.file, issue.path])).toContainEqual([file, path]);
  });

  it('names the file of a JSON syntax error', () => {
    expect(() => parseJsonFile(EXAM, '{ "id": ')).toThrow(`${EXAM} · (raiz): JSON inválido`);
  });

  it('accepts an essay that declares it has no rubric', () => {
    expect(
      issuesOf((f) => {
        f[NEXT] = nextEdition();
        position(f, NEXT).essay = { type: 'general_essay', rubric: null };
      }),
    ).toEqual([]);
  });

  it('accepts a court without exam when it is marked', () => {
    expect(
      issuesOf((f) =>
        f[COURTS].push({
          ...f[COURTS][0],
          id: 'tjac',
          acronym: 'TJAC',
          name: 'TJ do Acre',
          it_notice: 'none_known',
        }),
      ),
    ).toEqual([]);
  });
});

describe('SPEC-008 CA-7 — the incidence of a position', () => {
  const basisPath = 'trt3_2__analyst_it.incidence_basis.from';
  const withBasis =
    (from: string, change: (files: Files) => void = () => undefined) =>
    (files: Files) => {
      files[NEXT] = nextEdition();
      position(files, NEXT).incidence_basis = { from };
      change(files);
    };

  it.each<[string, (files: Files) => void, string, string]>([
    [
      'a missing topic',
      (f) => delete position(f).incidence.redes,
      'trt3__analyst_it.incidence',
      'redes',
    ],
    [
      'an unknown topic',
      (f) => (position(f).incidence.nenhum = 1),
      'trt3__analyst_it.incidence',
      'nenhum',
    ],
    [
      'a value other than 0, 0.5 and 1',
      (f) => (position(f).incidence.redes = 0.7),
      'positions.0.incidence.redes',
      '0,5',
    ],
    [
      'matrix and basis together',
      (f) => (position(f).incidence_basis = { from: 'trt1__analyst_it' }),
      'trt3__analyst_it.incidence_basis',
      'nunca as duas',
    ],
    ['a basis of another court', withBasis('trt1__analyst_it'), basisPath, 'outro tribunal'],
    ['a basis that does not exist', withBasis('nenhum'), basisPath, 'não existe'],
    ['itself as basis', withBasis('trt3_2__analyst_it'), basisPath, 'própria base'],
    [
      'a basis of another position',
      withBasis('trt3__analyst_it', (f) => {
        const next = position(f, NEXT);
        next.position = 'analyst_systems_analysis';
        next.id = 'trt3_2__analyst_systems_analysis';
      }),
      'trt3_2__analyst_systems_analysis.incidence_basis.from',
      'outro cargo',
    ],
    [
      'a chain of bases',
      withBasis('trt3__analyst_it', (f) => {
        const third = structuredClone(nextEdition({ id: 'trt3_3' }));
        third.positions[0]!.id = 'trt3_3__analyst_it';
        third.positions[0]!.incidence_basis = { from: 'trt3_2__analyst_it' };
        f['data/catalog/exams/trt3_3.json'] = third;
      }),
      'trt3_3__analyst_it.incidence_basis.from',
      'cadeia',
    ],
  ])('refuses %s', (_label, change, path, text) => {
    const issue = issuesOf(change).find((candidate) => candidate.path === path);
    expect(issue?.message).toContain(text);
  });

  it('accepts a program that was not read (no matrix and no basis)', () => {
    expect(
      issuesOf((files) => {
        files[NEXT] = nextEdition();
        delete position(files, NEXT).incidence_basis;
      }),
    ).toEqual([]);
  });
});

describe('SPEC-008 CA-28 — the subtopic key in the JSON', () => {
  it('is required', () => {
    const issues = issuesOf((files) => delete files[TOPICS].topics[0].subtopics[0].key);
    expect(issues[0]).toMatchObject({ file: TOPICS, path: 'topics.0.subtopics.0.key' });
  });

  it('is not repeated inside a topic', () => {
    const issues = issuesOf((files) => {
      const [first, second] = files[TOPICS].topics[0].subtopics;
      second.key = first.key;
    });
    expect(issues).toEqual([
      { file: TOPICS, path: 'pdpj_stack.subtopics.key', message: '"java" está repetido' },
    ]);
  });
});
