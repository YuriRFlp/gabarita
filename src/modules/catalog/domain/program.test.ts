import { describe, expect, it } from 'vitest';
import { programBasis, programSummary } from './program.ts';

const own = (value: number) => ({
  value,
  basisExamPositionId: null,
});
const copied = (value: number) => ({
  value,
  basisExamPositionId: 'trt3__analyst_it',
});
const YEARS = new Map([['trt3__analyst_it', 2022]]);

describe('SPEC-008 CA-2 — the program of a position', () => {
  it('counts the topics with incidence 1 and 0.5, never the ones with 0', () => {
    expect(programSummary([own(1), own(1), own(0.5), own(0)])).toEqual({ covered: 2, partial: 1 });
  });

  it('is the own notice when the matrix has no declared basis', () => {
    expect(programBasis([own(1), own(0.5)], YEARS)).toEqual({
      kind: 'own_notice',
      covered: 1,
      partial: 1,
    });
  });

  it('names the position and the year of the previous notice', () => {
    expect(programBasis([copied(1), copied(0)], YEARS)).toEqual({
      kind: 'previous_notice',
      fromExamPositionId: 'trt3__analyst_it',
      fromYear: 2022,
      covered: 1,
      partial: 0,
    });
  });

  it('keeps the year null when it is unknown', () => {
    expect(programBasis([copied(1)], new Map())).toMatchObject({ fromYear: null });
  });

  it('is not read when there is no row', () => {
    expect(programBasis([], YEARS)).toEqual({ kind: 'not_read' });
  });
});
