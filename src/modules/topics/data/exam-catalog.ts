import type { DbClient } from '@/shared/supabase';
import type { BoardExam, Exam } from '../domain';

const EXAM_COLUMNS =
  'id, court, year, target_weight, active, exam_board_id, exam_boards(name), incidences!inner()';

/**
 * Exams with their board; `count` lets the caller detect a result cut by the row limit. The inner
 * join keeps out catalog exams without the legacy matrix until SPEC-009 replaces it (SPEC-008 CA-14).
 */
export function selectExams(client: DbClient) {
  return client.from('exams').select(EXAM_COLUMNS, { count: 'exact' });
}

type ExamRow = NonNullable<Awaited<ReturnType<typeof selectExams>>['data']>[number];

/** Null without board, court or year: the row breaks the contract and the caller fails the load. */
export function toExam(row: ExamRow): Exam | null {
  if (!row.exam_boards || row.court === null || row.year === null) return null;
  return {
    id: row.id,
    court: row.court,
    year: row.year,
    examBoardName: row.exam_boards.name,
    targetWeight: row.target_weight,
    active: row.active,
  };
}

export function toBoardExam(row: ExamRow): BoardExam | null {
  if (row.exam_board_id === null) return null;
  const exam = toExam(row);
  return exam && { ...exam, examBoardId: row.exam_board_id };
}
