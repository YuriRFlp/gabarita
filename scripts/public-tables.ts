import { readFileSync } from 'node:fs';

const TYPES_PATH = new URL('../src/shared/supabase/database.types.ts', import.meta.url);

/** Reads the generated types (whose indentation is irregular, so tables are found by their `Row` block), so a new table is covered automatically after `db:types`. */
export function parsePublicTables(typesText: string): string[] {
  const start = typesText.indexOf('"public": {');
  const tablesStart = typesText.indexOf('Tables: {', start);
  const viewsStart = typesText.indexOf('Views: {', tablesStart);
  if (start === -1 || tablesStart === -1 || viewsStart === -1) {
    throw new Error('Could not find public.Tables in database.types.ts.');
  }
  const block = typesText.slice(tablesStart, viewsStart);
  return [...block.matchAll(/"([a-z0-9_]+)": \{\s+Row: \{/g)].map((match) => match[1]!).sort();
}

export function readPublicTables(): string[] {
  return parsePublicTables(readFileSync(TYPES_PATH, 'utf8'));
}

/** Tables with user_id: owner policy and FK to auth.users with on delete cascade. */
export const PERSONAL_TABLES: readonly string[] = [
  'materials',
  'settings',
  'study_sessions',
  'schedule_items',
  'mock_exams',
  'answers',
  'cards',
  'essays',
  'ai_requests',
  'exam_weights',
  'external_results',
  'user_targets',
];

/** Tables without user_id, reached through a personal parent. */
export const CHILD_TABLES: readonly string[] = ['review_logs', 'mock_exam_questions'];

/** Read-only for authenticated users; written only by the seed. */
export const REFERENCE_TABLES: readonly string[] = [
  'exam_boards',
  'rubrics',
  'exams',
  'topics',
  'subtopics',
  'incidences',
  'papers',
  'questions',
  'question_topics',
  'essay_prompts',
  'courts',
  'positions',
  'exam_courts',
  'exam_positions',
  'position_incidences',
];

/** No policy and no grant for anon or authenticated. */
export const INTERNAL_TABLES: readonly string[] = ['account_deletions'];

export type Classification =
  { ok: true } | { ok: false; unclassified: string[]; duplicated: string[]; unknown: string[] };

/** A new table must be placed in exactly one list, or the CA-7 test fails naming it. */
export function classifyTables(tables: readonly string[]): Classification {
  const lists = [PERSONAL_TABLES, CHILD_TABLES, REFERENCE_TABLES, INTERNAL_TABLES];
  const counts = new Map<string, number>();
  for (const name of lists.flat()) counts.set(name, (counts.get(name) ?? 0) + 1);
  const existing = new Set(tables);
  const unclassified = tables.filter((name) => !counts.has(name)).sort();
  const duplicated = [...counts]
    .filter(([, n]) => n > 1)
    .map(([name]) => name)
    .sort();
  const unknown = [...counts.keys()].filter((name) => !existing.has(name)).sort();
  if (unclassified.length === 0 && duplicated.length === 0 && unknown.length === 0) {
    return { ok: true };
  }
  return { ok: false, unclassified, duplicated, unknown };
}
