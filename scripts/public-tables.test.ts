import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CHILD_TABLES,
  INTERNAL_TABLES,
  PERSONAL_TABLES,
  REFERENCE_TABLES,
  classifyTables,
  parsePublicTables,
  readPublicTables,
} from './public-tables';

describe('parsePublicTables', () => {
  it('lists only the tables, not views, sorted', () => {
    const text = `"public": {
          Tables: {
            "b_table": {
              Row: {}
            },"a_table": {
              Row: {}
            }
          }
          Views: {
            "v_view": {
              Row: {}
            }
          }`;
    expect(parsePublicTables(text)).toEqual(['a_table', 'b_table']);
  });

  it('accepts digits in table names', () => {
    const text = `"public": {
          Tables: {
            "t2_table": {
              Row: {}
            }
          }
          Views: {`;
    expect(parsePublicTables(text)).toEqual(['t2_table']);
  });

  it('fails when the public schema is missing', () => {
    expect(() => parsePublicTables('export type X = {}')).toThrow();
  });
});

describe('readPublicTables', () => {
  it('finds the 23 tables of public', () => {
    expect(readPublicTables()).toHaveLength(23);
  });

  it('matches the lists of supabase/tests/rls.test.sql, list by list', () => {
    const sql = readFileSync(new URL('../supabase/tests/rls.test.sql', import.meta.url), 'utf8');
    const read = (list: string): string[] => {
      const match = sql.match(new RegExp(`insert into ${list} values([^;]*);`));
      return [...(match?.[1] ?? '').matchAll(/\('([a-z_]+)'\)/g)].map((m) => m[1]!).sort();
    };
    expect(read('personal_tables')).toEqual([...PERSONAL_TABLES].sort());
    expect(read('child_tables')).toEqual([...CHILD_TABLES].sort());
    expect(read('reference_tables')).toEqual([...REFERENCE_TABLES].sort());
    expect(read('internal_tables')).toEqual([...INTERNAL_TABLES].sort());
  });
});

describe('CA-7 — classifyTables', () => {
  it('accepts the tables of database.types.ts', () => {
    expect(classifyTables(readPublicTables())).toEqual({ ok: true });
  });

  it('names a table that has no classification', () => {
    expect(classifyTables([...readPublicTables(), 'new_table'])).toMatchObject({
      ok: false,
      unclassified: ['new_table'],
    });
  });

  it('flags a classified table that no longer exists', () => {
    const tables = readPublicTables().filter((name) => name !== 'cards');
    expect(classifyTables(tables)).toMatchObject({ ok: false, unknown: ['cards'] });
  });

  it('keeps every table in exactly one list', () => {
    const all = [PERSONAL_TABLES, CHILD_TABLES, REFERENCE_TABLES, INTERNAL_TABLES].flat();
    expect(new Set(all).size).toBe(all.length);
  });
});
