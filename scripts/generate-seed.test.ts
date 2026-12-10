import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = new URL('..', import.meta.url).pathname;
const SCRIPT = join(ROOT, 'scripts/generate_seed.py');
const SOURCE = join(ROOT, 'data/seed/court_it_taxonomy_v0.3.json');
const COMMITTED_SEED = join(ROOT, 'supabase/seed.sql');

const workDir = mkdtempSync(join(tmpdir(), 'gabarita-seed-'));
afterAll(() => rmSync(workDir, { recursive: true, force: true }));

function generate(source: string, name: string): string {
  const output = join(workDir, name);
  execFileSync('python3', ['-I', SCRIPT, '--source', source, '--output', output], {
    stdio: 'pipe',
  });
  return readFileSync(output, 'utf8');
}

function topicFilters(seed: string): Map<string, { courtOnly: string; window: string }> {
  const filters = new Map<string, { courtOnly: string; window: string }>();
  const pattern =
    /^insert into topics .* values \('([a-z0-9_]+)', .*, (true|false), (null|\d+)\) on conflict/gm;
  for (const match of seed.matchAll(pattern)) {
    filters.set(match[1]!, { courtOnly: match[2]!, window: match[3]! });
  }
  return filters;
}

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

describe('generate_seed.py — SPEC-006, CA-48', () => {
  const seed = generate(SOURCE, 'seed.sql');
  const filters = topicFilters(seed);

  it('produces exactly the committed supabase/seed.sql from the taxonomy JSON', () => {
    expect(seed).toBe(readFileSync(COMMITTED_SEED, 'utf8'));
  });

  it('writes court_only and recency_window_years for each of the 38 topics', () => {
    expect(filters.size).toBe(38);
  });

  it('marks court_only exactly in the topics of decision b', () => {
    const marked = [...filters].filter(([, f]) => f.courtOnly === 'true').map(([id]) => id);
    expect(marked.sort()).toEqual(COURT_ONLY);
  });

  it('sets a 5-year window exactly in the topics of decision c and no window elsewhere', () => {
    const windowed = [...filters].filter(([, f]) => f.window !== 'null');
    expect(windowed.map(([id]) => id).sort()).toEqual(FIVE_YEARS);
    expect(windowed.every(([, f]) => f.window === '5')).toBe(true);
  });

  it('rewrites both columns on conflict, so a seeded database picks up changes (ADR-004)', () => {
    const topicLines = seed.split('\n').filter((line) => line.startsWith('insert into topics '));
    expect(
      topicLines.every(
        (line) =>
          line.includes('court_only = excluded.court_only') &&
          line.includes('recency_window_years = excluded.recency_window_years'),
      ),
    ).toBe(true);
  });

  it('never writes questions, papers, question links or personal results', () => {
    expect(seed).not.toMatch(
      /\b(insert into|update|delete from|truncate)\s+(papers|questions|question_topics|external_results|answers)\b/i,
    );
  });

  it('defaults missing keys to false and null', () => {
    const json = JSON.parse(readFileSync(SOURCE, 'utf8'));
    delete json.taxonomy.specific[0].court_only;
    delete json.taxonomy.specific[0].recency_window_years;
    const source = join(workDir, 'missing-keys.json');
    writeFileSync(source, JSON.stringify(json));
    const id = json.taxonomy.specific[0].id;
    expect(topicFilters(generate(source, 'missing-keys.sql')).get(id)).toEqual({
      courtOnly: 'false',
      window: 'null',
    });
  });

  it.each([
    ['court_only', 'yes'],
    ['recency_window_years', 0],
    ['recency_window_years', 2.5],
    ['recency_window_years', true],
  ])('fails loudly when %s is %s', (key, value) => {
    const json = JSON.parse(readFileSync(SOURCE, 'utf8'));
    json.taxonomy.specific[0][key] = value;
    const source = join(workDir, `invalid-${key}.json`);
    writeFileSync(source, JSON.stringify(json));
    expect(() => generate(source, `invalid-${key}.sql`)).toThrow();
  });
});
