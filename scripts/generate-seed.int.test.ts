import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, readCatalogFiles } from './catalog/load-catalog.ts';
import { generateSeed } from './generate-seed.ts';
import { connectionConfig } from './question-bank/load-target.ts';

const SEEDED_TABLES = [
  'exam_boards',
  'rubrics',
  'courts',
  'positions',
  'topics',
  'subtopics',
  'exams',
  'exam_courts',
  'exam_positions',
  'position_incidences',
  'incidences',
];

const files = readCatalogFiles();
// Everything runs in one transaction rolled back at the end, so the fixture never reaches the other tests.
const client = new pg.Client(connectionConfig({ kind: 'local', readOnly: false }));

const statements = (seed: string) => seed.replace(/^(begin|commit);$/gm, '');

async function rows<T extends pg.QueryResultRow>(sql: string): Promise<T[]> {
  return (await client.query<T>(sql)).rows;
}

/** The whole content of every seeded table, as text. */
async function snapshot(): Promise<Record<string, string>> {
  const content: Record<string, string> = {};
  for (const table of SEEDED_TABLES) {
    const [row] = await rows<{ content: string }>(
      `select coalesce(string_agg(t::text, E'\\n' order by t::text), '') as content from ${table} t`,
    );
    content[table] = row!.content;
  }
  return content;
}

beforeAll(async () => {
  await client.connect();
  await client.query('begin');
});

afterAll(async () => {
  await client.query('rollback');
  await client.end();
});

describe('SPEC-008 CA-8 and CA-28 — the seed on a database that is already in use', () => {
  it('keeps the subtopic ids, fills every key and changes nothing when applied again', async () => {
    const seed = statements(generateSeed(parseCatalog(files)));
    const ids = await rows('select id, topic_id, name from subtopics order by id');
    // Back to how production is before the first run: only the original columns and tables are filled.
    await client.query(`
      delete from position_incidences;
      delete from exam_positions;
      delete from exam_courts;
      delete from positions;
      delete from courts;
      update subtopics set key = null;
      update exams set status = null, notice_url = null, source_url = null, verified_at = null;
    `);

    await client.query(seed);
    const once = await snapshot();
    await client.query(seed);

    expect(await snapshot()).toEqual(once);
    expect(await rows('select id, topic_id, name from subtopics order by id')).toEqual(ids);
    expect(await rows('select id from subtopics where key is null')).toEqual([]);
    expect(
      await rows(
        `select id from exams where id = any(array['${Object.keys(parseCatalog(files).legacyExams).join("','")}'])
          and (status is null or source_url is null or verified_at is null)`,
      ),
    ).toEqual([]);
  });
});

describe('SPEC-008 CA-9 — a position that uses the program of the previous notice', () => {
  it('gets the matrix of its basis, row by row, with the basis declared', async () => {
    const next = {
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
    };
    const catalog = parseCatalog({ ...files, 'data/catalog/exams/trt3_2.json': next });

    await client.query(statements(generateSeed(catalog)));

    const matrix = (position: string) =>
      rows<{ topic_id: string; value: string }>(
        `select topic_id, value from position_incidences where exam_position_id = '${position}' order by topic_id`,
      );
    const copied = await matrix('trt3_2__analyst_it');
    expect(copied).toHaveLength(38);
    expect(copied).toEqual(await matrix('trt3__analyst_it'));
    expect(
      await rows(
        `select distinct basis::text, basis_exam_position_id from position_incidences
          where exam_position_id = 'trt3_2__analyst_it'`,
      ),
    ).toEqual([{ basis: 'previous_notice', basis_exam_position_id: 'trt3__analyst_it' }]);
    expect(await rows(`select 1 from incidences where exam_id = 'trt3_2'`)).toEqual([]);
  });
});
