import type { ProgramBasis } from './catalog-types.ts';

export type PositionIncidence = {
  value: number;
  /** Null for the own notice; the database keeps it in step with `basis` (SPEC-008 CA-12). */
  basisExamPositionId: string | null;
};

/** Topics charged in depth (incidence 1) and in part (0.5). */
export function programSummary(incidences: ReadonlyArray<Pick<PositionIncidence, 'value'>>): {
  covered: number;
  partial: number;
} {
  return {
    covered: incidences.filter(({ value }) => value === 1).length,
    partial: incidences.filter(({ value }) => value === 0.5).length,
  };
}

/**
 * Where the program of a position comes from. The generator writes one basis for the whole matrix
 * (SPEC-008 CA-9), so any row tells it. `examYears` maps an exam position to the year of its exam.
 */
export function programBasis(
  incidences: ReadonlyArray<PositionIncidence>,
  examYears: ReadonlyMap<string, number | null>,
): ProgramBasis {
  const [first] = incidences;
  if (!first) return { kind: 'not_read' };
  const summary = programSummary(incidences);
  if (first.basisExamPositionId === null) return { kind: 'own_notice', ...summary };
  return {
    kind: 'previous_notice',
    fromExamPositionId: first.basisExamPositionId,
    fromYear: examYears.get(first.basisExamPositionId) ?? null,
    ...summary,
  };
}
