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

/** The 27 federative units. */
// prettier-ignore
export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ',
  'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const;

export type CourtSphere = (typeof COURT_SPHERES)[number];
export type JusticeBranch = (typeof JUSTICE_BRANCHES)[number];
export type MacroRegion = (typeof MACRO_REGIONS)[number];
export type PositionLevel = (typeof POSITION_LEVELS)[number];
export type SpecialtyFamily = (typeof SPECIALTY_FAMILIES)[number];
export type ExamStatus = (typeof EXAM_STATUSES)[number];
export type ExamShift = (typeof EXAM_SHIFTS)[number];
export type IncidenceBasis = (typeof INCIDENCE_BASES)[number];
export type BrazilianState = (typeof BRAZILIAN_STATES)[number];

export type Court = {
  id: string;
  acronym: string;
  name: string;
  sphere: CourtSphere;
  branch: JusticeBranch;
  judicialRegion: number | null;
  macroRegion: MacroRegion | null;
  seatState: string;
  seatCity: string;
  /** Empty for a national court. */
  states: ReadonlyArray<string>;
  national: boolean;
  /** Calendar day, YYYY-MM-DD, like every date of the catalog. */
  verifiedAt: string;
};

export type Position = {
  id: string;
  level: PositionLevel;
  specialty: string;
  family: SpecialtyFamily;
};

export type CatalogExam = {
  id: string;
  courtIds: ReadonlyArray<string>;
  year: number | null;
  examBoardName: string | null;
  status: ExamStatus;
  noticeUrl: string | null;
  sourceUrl: string;
  verifiedAt: string;
  revision: number;
};

/** `covered` counts the topics with incidence 1 and `partial` the ones with 0.5. */
export type ProgramBasis =
  | { kind: 'own_notice'; covered: number; partial: number }
  | {
      kind: 'previous_notice';
      fromExamPositionId: string;
      fromYear: number | null;
      covered: number;
      partial: number;
    }
  | { kind: 'not_read' };

export type ExamPosition = {
  id: string;
  examId: string;
  position: Position;
  noticeTitle: string;
  initialSalary: { amount: number; year: number } | null;
  examDate: string | null;
  examShift: ExamShift | null;
};

export type ExamPositionWithProgram = ExamPosition & { program: ProgramBasis };

export type CatalogCourtEntry = {
  court: Court;
  exams: ReadonlyArray<CatalogExam>;
  positions: ReadonlyArray<ExamPosition>;
};

/** Only the page of a court reads the programs: the list would load every matrix for nothing. */
export type CourtDetail = Omit<CatalogCourtEntry, 'positions'> & {
  positions: ReadonlyArray<ExamPositionWithProgram>;
};
