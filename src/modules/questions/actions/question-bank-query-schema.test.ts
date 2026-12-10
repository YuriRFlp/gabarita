import { describe, expect, it } from 'vitest';
import { INVALID_COVERAGE_TARGET_MESSAGE, parseCoverageTarget } from './question-bank-query-schema';

describe('parseCoverageTarget — CA-41', () => {
  it('uses 30 when absent or empty, without a warning', () => {
    expect(parseCoverageTarget(undefined)).toEqual({ target: 30, invalid: false });
    expect(parseCoverageTarget('')).toEqual({ target: 30, invalid: false });
  });

  it('accepts integers from 1 to 500', () => {
    expect(parseCoverageTarget('1')).toEqual({ target: 1, invalid: false });
    expect(parseCoverageTarget(['500', '2'])).toEqual({ target: 500, invalid: false });
  });

  it.each(['0', '501', '2.5', 'abc'])('falls back to 30 with a warning for %s', (value) => {
    expect(parseCoverageTarget(value)).toEqual({ target: 30, invalid: true });
  });

  it('explains the fallback in Portuguese', () => {
    expect(INVALID_COVERAGE_TARGET_MESSAGE).toBe(
      'A meta de cobertura precisa ser um número inteiro de 1 a 500; vale a meta padrão de 30.',
    );
  });
});
