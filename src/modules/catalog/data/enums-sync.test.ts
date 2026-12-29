import { describe, expect, it } from 'vitest';
import { Constants } from '@/shared/supabase/database.types';
import {
  COURT_SPHERES,
  EXAM_SHIFTS,
  EXAM_STATUSES,
  INCIDENCE_BASES,
  JUSTICE_BRANCHES,
  MACRO_REGIONS,
  POSITION_LEVELS,
  SPECIALTY_FAMILIES,
} from '../domain';

const enums = Constants.public.Enums;

describe('SPEC-008 — catalog enums match the generated database enums, in the same order', () => {
  it.each([
    ['court_sphere', COURT_SPHERES, enums.court_sphere],
    ['justice_branch', JUSTICE_BRANCHES, enums.justice_branch],
    ['macro_region', MACRO_REGIONS, enums.macro_region],
    ['position_level', POSITION_LEVELS, enums.position_level],
    ['specialty_family', SPECIALTY_FAMILIES, enums.specialty_family],
    ['exam_status', EXAM_STATUSES, enums.exam_status],
    ['exam_shift', EXAM_SHIFTS, enums.exam_shift],
    ['incidence_basis', INCIDENCE_BASES, enums.incidence_basis],
  ])('%s', (_name, domain, database) => {
    expect([...domain]).toEqual([...database]);
  });
});
