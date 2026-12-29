import { z } from 'zod';
import {
  BRAZILIAN_STATES,
  EXAM_STATUSES,
  JUSTICE_BRANCHES,
  POSITION_LEVELS,
  type CatalogFilters,
} from '../domain';

const catalogQuerySchema = z.object({
  branch: z.enum(JUSTICE_BRANCHES).optional().catch(undefined),
  state: z.enum(BRAZILIAN_STATES).optional().catch(undefined),
  level: z.enum(POSITION_LEVELS).optional().catch(undefined),
  status: z.enum(EXAM_STATUSES).optional().catch(undefined),
});

export const courtIdSchema = z.string().regex(/^[a-z0-9_]{1,64}$/);

/** An unknown, empty or repeated parameter is ignored: the form sends `?branch=` for "Todos". */
export function parseCatalogQuery(
  searchParams: Record<string, string | string[] | undefined>,
): CatalogFilters {
  return catalogQuerySchema.parse(searchParams);
}
