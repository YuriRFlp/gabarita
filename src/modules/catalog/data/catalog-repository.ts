import type { DbClient } from '@/shared/supabase';
import {
  programBasis,
  type CatalogCourtEntry,
  type CatalogExam,
  type CourtDetail,
  type ExamPosition,
} from '../domain';

export type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;

const COURT_COLUMNS =
  'id, acronym, name, sphere, branch, judicial_region, macro_region, seat_state, seat_city, states, national, verified_at';
const EXAM_COLUMNS =
  'id, year, status, notice_url, source_url, verified_at, revision, exam_boards(name), exam_courts(court_id)';
const POSITION_COLUMNS =
  'id, exam_id, notice_title, initial_salary, salary_year, exam_date, exam_shift, positions(id, level, specialty, family)';
// The row limit applies per parent, so the 38 incidences of a position never reach it.
const PROGRAM_COLUMNS =
  'position_incidences!position_incidences_exam_position_id_fkey(value, basis_exam_position_id)';

const LIST_COLUMNS =
  `${COURT_COLUMNS}, exam_courts(exams(${EXAM_COLUMNS}, exam_positions(${POSITION_COLUMNS})))` as const;
const DETAIL_COLUMNS =
  `${COURT_COLUMNS}, exam_courts(exams(${EXAM_COLUMNS}, exam_positions(${POSITION_COLUMNS}, ${PROGRAM_COLUMNS})))` as const;

const selectList = (client: DbClient) =>
  client.from('courts').select(LIST_COLUMNS, { count: 'exact' });
const selectDetail = (client: DbClient, courtId: string) =>
  client.from('courts').select(DETAIL_COLUMNS, { count: 'exact' }).eq('id', courtId);

type RowOf<Query extends PromiseLike<{ data: unknown }>> =
  NonNullable<Awaited<Query>['data']> extends ReadonlyArray<infer Row> ? Row : never;
type CourtRow = RowOf<ReturnType<typeof selectList>>;
type DetailRow = RowOf<ReturnType<typeof selectDetail>>;
type ExamRow = CourtRow['exam_courts'][number]['exams'];
type PositionRow = ExamRow['exam_positions'][number];

/** Status, source and date are nullable in the database until the contraction (SPEC-008 phase C). */
function toCatalogExam(row: ExamRow): CatalogExam {
  if (row.status === null || row.source_url === null || row.verified_at === null) {
    throw new Error(`exam ${row.id} without status, source or verification date`);
  }
  return {
    id: row.id,
    courtIds: row.exam_courts.map((link) => link.court_id),
    year: row.year,
    examBoardName: row.exam_boards?.name ?? null,
    status: row.status,
    noticeUrl: row.notice_url,
    sourceUrl: row.source_url,
    verifiedAt: row.verified_at,
    revision: row.revision,
  };
}

function toExamPosition(row: PositionRow): ExamPosition {
  return {
    id: row.id,
    examId: row.exam_id,
    position: row.positions,
    noticeTitle: row.notice_title,
    initialSalary:
      row.initial_salary === null || row.salary_year === null
        ? null
        : { amount: row.initial_salary, year: row.salary_year },
    examDate: row.exam_date,
    examShift: row.exam_shift,
  };
}

function toEntry(row: CourtRow): CatalogCourtEntry {
  const exams = row.exam_courts.map((link) => link.exams);
  return {
    court: {
      id: row.id,
      acronym: row.acronym,
      name: row.name,
      sphere: row.sphere,
      branch: row.branch,
      judicialRegion: row.judicial_region,
      macroRegion: row.macro_region,
      seatState: row.seat_state,
      seatCity: row.seat_city,
      states: row.states,
      national: row.national,
      verifiedAt: row.verified_at,
    },
    exams: exams.map(toCatalogExam),
    positions: exams.flatMap((exam) => exam.exam_positions.map(toExamPosition)),
  };
}

function toDetail(row: DetailRow): CourtDetail {
  const exams = row.exam_courts.map((link) => link.exams);
  // The basis is always a position of the same court (SPEC-008 CA-7), so its year is at hand.
  const examYears = new Map(
    exams.flatMap((exam) => exam.exam_positions.map((position) => [position.id, exam.year])),
  );
  return {
    ...toEntry(row),
    positions: exams.flatMap((exam) =>
      exam.exam_positions.map((position) => ({
        ...toExamPosition(position),
        program: programBasis(
          position.position_incidences.map((incidence) => ({
            value: incidence.value,
            basisExamPositionId: incidence.basis_exam_position_id,
          })),
          examYears,
        ),
      })),
    ),
  };
}

type RowsResult<Row> = { data: Row[] | null; count: number | null; error: unknown };

async function read<Row, Entry>(
  reader: string,
  query: PromiseLike<RowsResult<Row>>,
  toValue: (row: Row) => Entry,
): Promise<LoadResult<Entry[]>> {
  try {
    const { data, count, error } = await query;
    if (error || !data) {
      console.error(`${reader}: read failed`, error);
      return LOAD_FAILED;
    }
    if (count !== data.length) {
      console.error(`${reader}: result truncated by the row limit`);
      return LOAD_FAILED;
    }
    return { ok: true, value: data.map(toValue) };
  } catch (error) {
    console.error(`${reader}: unexpected failure`, error);
    return LOAD_FAILED;
  }
}

/** Every court with its exams and positions, in no particular order. */
export function readCatalog(client: DbClient): Promise<LoadResult<CatalogCourtEntry[]>> {
  return read('readCatalog', selectList(client), toEntry);
}

/** `value: null` means the court does not exist. */
export async function readCourtDetail(
  client: DbClient,
  courtId: string,
): Promise<LoadResult<CourtDetail | null>> {
  const result = await read('readCourtDetail', selectDetail(client, courtId), toDetail);
  return result.ok ? { ok: true, value: result.value[0] ?? null } : result;
}
