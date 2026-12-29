import { describe, expect, it } from 'vitest';
import { courtIdSchema, parseCatalogQuery } from './catalog-query-schema';

describe('SPEC-008 CA-4 — filters in the URL', () => {
  it('reads the four filters', () => {
    const query = { branch: 'labor', state: 'MG', level: 'analyst', status: 'expected' };
    expect(parseCatalogQuery(query)).toEqual(query);
  });

  it.each([
    ['unknown', { branch: 'x', state: 'XX', level: 'x', status: 'x', other: 'x' }],
    ['empty', { branch: '', state: '', level: '', status: '' }],
    ['repeated', { branch: ['labor', 'state'] }],
    ['missing', {}],
  ])('ignores %s values', (_label, query) => {
    const filters = parseCatalogQuery(query);
    expect(Object.values(filters).filter((value) => value !== undefined)).toEqual([]);
    expect(filters).not.toHaveProperty('other');
  });

  it('accepts only the format of a court id', () => {
    expect(courtIdSchema.safeParse('trt3').success).toBe(true);
    expect(courtIdSchema.safeParse('../x').success).toBe(false);
  });
});
