import { z } from 'zod';
import { DEFAULT_COVERAGE_TARGET, MAX_COVERAGE_TARGET } from '../domain';

export const INVALID_COVERAGE_TARGET_MESSAGE = `A meta de cobertura precisa ser um número inteiro de 1 a ${MAX_COVERAGE_TARGET}; vale a meta padrão de ${DEFAULT_COVERAGE_TARGET}.`;

/** ?target= of /questions: integer 1 to 500; invalid falls back to 30 with a warning (CA-41). */
export function parseCoverageTarget(value: string | string[] | undefined): {
  target: number;
  invalid: boolean;
} {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw === '') return { target: DEFAULT_COVERAGE_TARGET, invalid: false };
  const parsed = z.coerce.number().int().min(1).max(MAX_COVERAGE_TARGET).safeParse(raw);
  return parsed.success
    ? { target: parsed.data, invalid: false }
    : { target: DEFAULT_COVERAGE_TARGET, invalid: true };
}
