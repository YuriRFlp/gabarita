import { describe, expect, it } from 'vitest';
import { STATEMENT_EXCERPT_LENGTH, statementExcerpt } from './display';

describe('statementExcerpt', () => {
  it('keeps a short statement whole, on one line', () => {
    expect(statementExcerpt('  Qual forma normal\n elimina dependências?  ')).toBe(
      'Qual forma normal elimina dependências?',
    );
  });

  it('keeps a statement of exactly 160 characters', () => {
    const statement = 'a'.repeat(STATEMENT_EXCERPT_LENGTH);

    expect(statementExcerpt(statement)).toBe(statement);
  });

  it('cuts a longer statement at a word, within 160 characters, ending in "…"', () => {
    const excerpt = statementExcerpt(`${'palavra '.repeat(30)}fim`);

    expect(excerpt.length).toBeLessThanOrEqual(STATEMENT_EXCERPT_LENGTH);
    expect(excerpt).toMatch(/palavra…$/);
  });

  it('cuts inside a word when there is no space to cut at', () => {
    const excerpt = statementExcerpt('x'.repeat(200));

    expect(excerpt).toBe(`${'x'.repeat(STATEMENT_EXCERPT_LENGTH - 1)}…`);
  });
});
