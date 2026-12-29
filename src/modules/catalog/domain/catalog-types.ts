export const COURT_SPHERES = ['federal', 'state'] as const;
/** In display order. */
export const JUSTICE_BRANCHES = [
  'superior',
  'federal',
  'labor',
  'electoral',
  'military',
  'state',
] as const;
export const MACRO_REGIONS = ['north', 'northeast', 'midwest', 'southeast', 'south'] as const;
export const POSITION_LEVELS = ['technician', 'analyst'] as const;
export const SPECIALTY_FAMILIES = [
  'development',
  'infrastructure',
  'data',
  'security',
  'general_it',
] as const;
/** In the order an exam goes through them; the database compares by the same order. */
export const EXAM_STATUSES = [
  'expected',
  'authorized',
  'board_defined',
  'notice_published',
  'exam_taken',
  'result_published',
] as const;
export const EXAM_SHIFTS = ['morning', 'afternoon', 'evening', 'full_day'] as const;
export const INCIDENCE_BASES = ['own_notice', 'previous_notice'] as const;

export type CourtSphere = (typeof COURT_SPHERES)[number];
export type JusticeBranch = (typeof JUSTICE_BRANCHES)[number];
export type MacroRegion = (typeof MACRO_REGIONS)[number];
export type PositionLevel = (typeof POSITION_LEVELS)[number];
export type SpecialtyFamily = (typeof SPECIALTY_FAMILIES)[number];
export type ExamStatus = (typeof EXAM_STATUSES)[number];
export type ExamShift = (typeof EXAM_SHIFTS)[number];
export type IncidenceBasis = (typeof INCIDENCE_BASES)[number];
