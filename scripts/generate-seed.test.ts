import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadCatalog } from './catalog/load-catalog.ts';
import { generateSeed } from './generate-seed.ts';

const COMMITTED_SEED = new URL('../supabase/seed.sql', import.meta.url);

const catalog = loadCatalog();
const seed = generateSeed(catalog);
const lines = seed.split('\n');
const inserts = (table: string) => lines.filter((line) => line.startsWith(`insert into ${table} `));

// SPEC-006, decisions b and c.
const COURT_ONLY = [
  'cnj_normativos',
  'contratacoes_ti',
  'legislacao_mg',
  'legislacao_tribunal',
  'pdpj_stack',
];
const FIVE_YEARS = [
  'cnj_normativos',
  'devops_cicd',
  'ia_ml',
  'lgpd',
  'licitacoes',
  'nuvem_virtualizacao',
  'seg_aplicacoes',
];

describe('SPEC-008 CA-8 — generateSeed', () => {
  it('produces exactly the committed supabase/seed.sql', () => {
    expect(seed).toBe(readFileSync(COMMITTED_SEED, 'utf8'));
  });

  it('never deletes, and every insert says what to do on conflict', () => {
    expect(seed).not.toMatch(/^\s*(delete|truncate|drop)\b/im);
    const statements = lines.filter((line) => line.startsWith('insert into '));
    expect(statements.every((line) => / on conflict \([a-z_, ]+\) do /.test(line))).toBe(true);
  });

  it('writes the legacy matrix only for the 14 exams, and one own_notice row for each legacy row', () => {
    const program = (basis: string) =>
      inserts('position_incidences').filter((line) => line.includes(`'${basis}'`));

    expect(inserts('exams')).toHaveLength(27);
    expect(inserts('incidences')).toHaveLength(14 * 38);
    expect(program('own_notice')).toHaveLength(14 * 38);
    expect(program('previous_notice')).toHaveLength(13 * 38);
  });

  it('matches subtopics by name while the keys are not in production (CA-28)', () => {
    expect(inserts('subtopics')).toHaveLength(218);
    expect(
      inserts('subtopics').every((line) =>
        line.endsWith(
          'on conflict (topic_id, name) do update set key = excluded.key, sort_order = excluded.sort_order;',
        ),
      ),
    ).toBe(true);
  });

  it('escapes quotes in text', () => {
    const [board, ...others] = catalog.examBoards;
    const quoted = generateSeed({
      ...catalog,
      examBoards: [{ ...board!, name: "Banca d'Oeste" }, ...others],
    });
    expect(quoted).toContain("'Banca d''Oeste'");
  });
});

describe('SPEC-006 CA-48 — practice filters in the seed', () => {
  it('has court_only exactly in the topics of decision b', () => {
    const marked = catalog.topics.filter((topic) => topic.court_only).map((topic) => topic.id);
    expect(marked.sort()).toEqual(COURT_ONLY);
  });

  it('has a 5-year window exactly in the topics of decision c and no window elsewhere', () => {
    const windowed = catalog.topics.filter((topic) => topic.recency_window_years !== null);
    expect(windowed.map((topic) => topic.id).sort()).toEqual(FIVE_YEARS);
    expect(windowed.every((topic) => topic.recency_window_years === 5)).toBe(true);
  });

  it('rewrites both columns on conflict, so a seeded database picks up changes (ADR-004)', () => {
    expect(inserts('topics')).toHaveLength(38);
    expect(
      inserts('topics').every(
        (line) =>
          line.includes('court_only = excluded.court_only') &&
          line.includes('recency_window_years = excluded.recency_window_years'),
      ),
    ).toBe(true);
  });

  it('never writes questions, papers, question links or personal results', () => {
    expect(seed).not.toMatch(
      /\b(insert into|update|delete from|truncate)\s+(papers|questions|question_topics|external_results|answers|user_targets)\b/i,
    );
  });
});
