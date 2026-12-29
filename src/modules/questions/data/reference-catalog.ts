import type { DbClient } from '@/shared/supabase';
import type { PromptCatalog, QuestionFormat } from '../domain';

export type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };

export const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;

export type ExamBoard = { id: string; name: string; defaultFormat: QuestionFormat };

/** Everything the prompts and the import validation need: PromptCatalog plus board names. */
export type ReferenceCatalog = PromptCatalog & { examBoardNames: ReadonlyMap<string, string> };

const agencyCollator = new Intl.Collator('pt-BR', { numeric: true });

/** The 7 exam boards, by name. */
export async function readExamBoards(client: DbClient): Promise<LoadResult<ExamBoard[]>> {
  try {
    const { data, error } = await client
      .from('exam_boards')
      .select('id, name, default_format')
      .order('name');
    if (error || !data) {
      console.error('readExamBoards: read failed', error);
      return LOAD_FAILED;
    }
    return {
      ok: true,
      value: data.map((row) => ({ id: row.id, name: row.name, defaultFormat: row.default_format })),
    };
  } catch (error) {
    console.error('readExamBoards: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/** Boards, exams (id, court, year, board), topics with subtopics and the agencies already in papers. */
export async function readReferenceCatalog(
  client: DbClient,
): Promise<LoadResult<ReferenceCatalog>> {
  try {
    const [boards, exams, topics, agencies] = await Promise.all([
      readExamBoards(client),
      // Catalog exams without the legacy matrix stay out until SPEC-009 replaces it (SPEC-008 CA-14).
      client
        .from('exams')
        .select('id, court, year, exam_board_id, incidences!inner()', { count: 'exact' })
        .order('id'),
      client
        .from('topics')
        .select('id, name, category, sort_order, subtopics(id, name, sort_order)', {
          count: 'exact',
        })
        .order('sort_order'),
      client.from('papers').select('agency').limit(1000),
    ]);
    const failure = exams.error ?? topics.error ?? agencies.error;
    if (!boards.ok || failure || !exams.data || !topics.data || !agencies.data) {
      console.error('readReferenceCatalog: read failed', failure);
      return LOAD_FAILED;
    }
    if (exams.count !== exams.data.length || topics.count !== topics.data.length) {
      console.error('readReferenceCatalog: result truncated by the row limit');
      return LOAD_FAILED;
    }

    const mappedExams: ReferenceCatalog['exams'][number][] = [];
    for (const row of exams.data) {
      if (row.exam_board_id === null || row.court === null || row.year === null) {
        console.error('readReferenceCatalog: exam without board, court or year', row.id);
        return LOAD_FAILED;
      }
      mappedExams.push({
        id: row.id,
        examBoardId: row.exam_board_id,
        year: row.year,
        court: row.court,
      });
    }

    return {
      ok: true,
      value: {
        examBoards: boards.value.map(({ id, defaultFormat }) => ({ id, defaultFormat })),
        examBoardNames: new Map(boards.value.map((board) => [board.id, board.name])),
        exams: mappedExams,
        topics: topics.data.map((row) => ({
          id: row.id,
          category: row.category,
          subtopics: [...row.subtopics]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((subtopic) => ({ id: subtopic.id, name: subtopic.name })),
        })),
        topicNames: new Map(topics.data.map((row) => [row.id, row.name])),
        knownAgencies: [...new Set(agencies.data.map((row) => row.agency))].sort(
          agencyCollator.compare,
        ),
      },
    };
  } catch (error) {
    console.error('readReferenceCatalog: unexpected failure', error);
    return LOAD_FAILED;
  }
}
