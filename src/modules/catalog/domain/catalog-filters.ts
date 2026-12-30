import {
  JUSTICE_BRANCHES,
  POSITION_LEVELS,
  type BrazilianState,
  type CatalogCourtEntry,
  type CatalogExam,
  type ExamPosition,
  type ExamStatus,
  type JusticeBranch,
  type PositionLevel,
} from './catalog-types.ts';

export type CatalogFilters = {
  branch?: JusticeBranch | undefined;
  state?: BrazilianState | undefined;
  level?: PositionLevel | undefined;
  status?: ExamStatus | undefined;
};

const numericCollator = new Intl.Collator('pt-BR', { numeric: true });

/** Branch in display order, then acronym with TRT-2 before TRT-15. */
export function sortCourts(entries: ReadonlyArray<CatalogCourtEntry>): CatalogCourtEntry[] {
  return [...entries].sort(
    (a, b) =>
      JUSTICE_BRANCHES.indexOf(a.court.branch) - JUSTICE_BRANCHES.indexOf(b.court.branch) ||
      numericCollator.compare(a.court.acronym, b.court.acronym),
  );
}

/** Newest first. Only an expected exam has no year, so it comes before the dated ones. */
export function sortExams(exams: ReadonlyArray<CatalogExam>): CatalogExam[] {
  const yearOf = (exam: CatalogExam) => exam.year ?? Number.MAX_SAFE_INTEGER;
  return [...exams].sort((a, b) => yearOf(b) - yearOf(a) || numericCollator.compare(b.id, a.id));
}

/** The exam that stands for the court in the list: the newest one or, under a status filter, the newest with it. */
export function highlightedExam(
  exams: ReadonlyArray<CatalogExam>,
  { status }: CatalogFilters,
): CatalogExam | undefined {
  return sortExams(exams).find((exam) => !status || exam.status === status);
}

/** Level in display order, then specialty and id, so the order never depends on the database. */
export function sortPositions<T extends ExamPosition>(positions: ReadonlyArray<T>): T[] {
  return [...positions].sort(
    (a, b) =>
      POSITION_LEVELS.indexOf(a.position.level) - POSITION_LEVELS.indexOf(b.position.level) ||
      numericCollator.compare(a.position.specialty, b.position.specialty) ||
      numericCollator.compare(a.id, b.id),
  );
}

/** Filters add up; each one asks for at least one exam or position of the court that matches it. */
export function filterCatalog(
  entries: ReadonlyArray<CatalogCourtEntry>,
  { branch, state, level, status }: CatalogFilters,
): CatalogCourtEntry[] {
  return sortCourts(
    entries.filter(
      ({ court, exams, positions }) =>
        (!branch || court.branch === branch) &&
        (!state || court.national || court.states.includes(state)) &&
        (!level || positions.some(({ position }) => position.level === level)) &&
        (!status || exams.some((exam) => exam.status === status)),
    ),
  );
}
