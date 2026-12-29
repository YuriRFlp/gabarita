import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import { getCatalog, getCourtDetail } from './get-catalog';

const FAILURE = { ok: false, error: 'load_failed' };

const exam = (overrides: object = {}) => ({
  id: 'unificado',
  year: 2024,
  status: 'exam_taken',
  notice_url: null,
  source_url: 'https://www.example.com',
  verified_at: '2026-12-28',
  revision: 1,
  exam_boards: null,
  exam_courts: [{ court_id: 'tre_mg' }, { court_id: 'tre_sp' }],
  exam_positions: [
    {
      id: 'unificado__analyst_it',
      exam_id: 'unificado',
      notice_title: 'Analista',
      initial_salary: null,
      salary_year: null,
      exam_date: null,
      exam_shift: null,
      positions: { id: 'analyst_it', level: 'analyst', specialty: 'TI', family: 'general_it' },
      position_incidences: [],
    },
  ],
  ...overrides,
});
const court = (id: string, exams = [exam()]) => ({
  id,
  acronym: id,
  name: id,
  branch: 'electoral',
  states: ['MG'],
  exam_courts: exams.map((item) => ({ exams: item })),
});
const clientWith = (data: unknown, count?: number) =>
  createFakeTablesClient({
    results: { 'courts:select': { data, error: null, ...(count === undefined ? {} : { count }) } },
  }).client;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SPEC-008 CA-15 — catalog totals', () => {
  it('counts a unified exam once and shows it in each of its courts', async () => {
    const result = await getCatalog(clientWith([court('tre_mg'), court('tre_sp')]), {});

    expect(result).toMatchObject({
      ok: true,
      value: { totals: { courts: 2, exams: 1, positions: 1 } },
    });
    if (result.ok) expect(result.value.entries.map(({ exams }) => exams.length)).toEqual([1, 1]);
  });

  it('keeps the totals of the whole catalog when a filter hides courts', async () => {
    const result = await getCatalog(clientWith([court('tre_mg')]), { branch: 'labor' });

    expect(result).toMatchObject({ value: { entries: [], totals: { courts: 1 } } });
  });
});

describe('SPEC-008 CA-19 — the catalog cannot be read', () => {
  it.each([
    ['the query fails', { results: { 'courts:select': { data: null, error: { message: 'x' } } } }],
    ['the connection drops', { throwOn: ['courts:select'] }],
  ])('fails without technical detail when %s', async (_label, options) => {
    const { client } = createFakeTablesClient(options);

    expect(await getCatalog(client, {})).toEqual(FAILURE);
    expect(await getCourtDetail(client, 'trt3')).toEqual(FAILURE);
  });

  it('fails when the row limit cuts the list', async () => {
    expect(await getCatalog(clientWith([court('tre_mg')], 2), {})).toEqual(FAILURE);
  });

  it('fails when an exam has no status yet', async () => {
    const rows = [court('tre_mg', [exam({ status: null })])];
    expect(await getCatalog(clientWith(rows), {})).toEqual(FAILURE);
  });
});

describe('SPEC-008 CA-18 — a court that does not exist', () => {
  it('is null, not a failure', async () => {
    expect(await getCourtDetail(clientWith([]), 'inexistente')).toEqual({ ok: true, value: null });
  });
});
