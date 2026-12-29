// Database access of the question loader: a direct connection as the database owner (ADR-026).
import pg from 'pg';
import type {
  BatchPaper,
  ImportContext,
} from '../../src/modules/questions/domain/question-types.ts';
import type {
  ExistingQuestionRef,
  StoredPaperRef,
} from '../../src/modules/questions/domain/load-plan.ts';

export type LoadPaperResult =
  { ok: true; paperId: string; loadedCount: number } | { ok: false; code: string; message: string };

export type LoadTarget = {
  readCatalog(): Promise<ImportContext>;
  findPaperBySourceKey(key: string): Promise<StoredPaperRef | null>;
  findPaperByNaturalKey(paper: BatchPaper): Promise<StoredPaperRef | null>;
  findExistingHashes(hashes: ReadonlyArray<string>): Promise<Map<string, ExistingQuestionRef>>;
  loadPaper(paperRow: unknown, questionRows: ReadonlyArray<unknown>): Promise<LoadPaperResult>;
  close(): Promise<void>;
};

export type TargetOptions =
  | { kind: 'local'; readOnly: boolean }
  | { kind: 'remote'; poolerUrl: string; password: string; ca: string; readOnly: boolean };

// The published default of every local Supabase stack, not a secret.
const LOCAL_CONNECTION = {
  host: '127.0.0.1',
  port: 54322,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
};

export function connectionConfig(options: TargetOptions): pg.ClientConfig {
  if (options.kind === 'local') return { ...LOCAL_CONNECTION };
  const url = new URL(options.poolerUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: options.password,
    database: url.pathname.slice(1) || 'postgres',
    // The server certificate is verified against Supabase's own root, never skipped.
    ssl: { ca: options.ca, rejectUnauthorized: true },
  };
}

type StoredRow = { id: string; source_key: string | null; created_at: Date };

const toRef = (row: StoredRow | undefined): StoredPaperRef | null =>
  row ? { id: row.id, sourceKey: row.source_key, createdAt: row.created_at } : null;

// Only the code and the constraint name: Postgres details can quote the failing row, which is exam text.
function describeWriteError(error: unknown): { code: string; message: string } {
  const { code = 'unknown', constraint } = (error ?? {}) as {
    code?: string;
    constraint?: string;
  };
  if (code === '23505' && constraint === 'questions_content_hash_key') {
    return { code, message: 'uma das questões já está no banco' };
  }
  if (code === '23505') return { code, message: 'a prova já está no banco' };
  return { code, message: `erro ${code}${constraint ? ` (${constraint})` : ''}` };
}

export async function openLoadTarget(options: TargetOptions): Promise<LoadTarget> {
  const client = new pg.Client(connectionConfig(options));
  // A dropped connection fails the next query; without a listener it would crash the process.
  client.on('error', () => {});
  await client.connect();
  if (options.readOnly) await client.query('set session characteristics as transaction read only');

  return {
    async readCatalog() {
      const boards = await client.query<{
        id: string;
        default_format: ImportContext['examBoards'][number]['defaultFormat'];
      }>('select id, default_format from exam_boards order by id');
      const exams = await client.query<{
        id: string;
        exam_board_id: string | null;
        year: number | null;
        court: string | null;
      }>(
        // Catalog exams without the legacy matrix stay out until SPEC-009 replaces it (SPEC-008 CA-14).
        `select e.id, e.exam_board_id, e.year, e.court from exams e
          where exists (select 1 from incidences i where i.exam_id = e.id)
          order by e.id`,
      );
      const topics = await client.query<{ id: string; category: 'specific' | 'general' }>(
        'select id, category from topics order by sort_order',
      );
      const subtopics = await client.query<{ id: string; topic_id: string; name: string }>(
        'select id, topic_id, name from subtopics order by sort_order',
      );
      return {
        examBoards: boards.rows.map((row) => ({ id: row.id, defaultFormat: row.default_format })),
        exams: exams.rows.map((row) => {
          if (row.exam_board_id === null || row.year === null || row.court === null) {
            throw new Error(`o concurso ${row.id} está sem banca, ano ou tribunal no banco`);
          }
          return {
            id: row.id,
            examBoardId: row.exam_board_id,
            year: row.year,
            court: row.court,
          };
        }),
        topics: topics.rows.map((topic) => ({
          id: topic.id,
          category: topic.category,
          subtopics: subtopics.rows
            .filter((subtopic) => subtopic.topic_id === topic.id)
            .map((subtopic) => ({ id: subtopic.id, name: subtopic.name })),
        })),
      };
    },
    async findPaperBySourceKey(key) {
      const { rows } = await client.query<StoredRow>(
        'select id, source_key, created_at from papers where source_key = $1',
        [key],
      );
      return toRef(rows[0]);
    },
    async findPaperByNaturalKey(paper) {
      const { rows } = await client.query<StoredRow>(
        `select id, source_key, created_at from papers
          where exam_board_id = $1 and agency = $2 and year = $3 and position = $4`,
        [paper.examBoardId, paper.agency, paper.year, paper.position],
      );
      return toRef(rows[0]);
    },
    async findExistingHashes(hashes) {
      const { rows } = await client.query<{
        content_hash: string;
        source_key: string | null;
        number: number | null;
      }>(
        `select q.content_hash, p.source_key, q.number
           from questions q left join papers p on p.id = q.paper_id
          where q.content_hash = any($1::text[])`,
        [hashes],
      );
      return new Map(
        rows.map((row) => [row.content_hash, { sourceKey: row.source_key, number: row.number }]),
      );
    },
    async loadPaper(paperRow, questionRows) {
      try {
        const { rows } = await client.query<{ paper_id: string; loaded_count: number }>(
          'select paper_id, loaded_count from load_exam_paper($1::jsonb, $2::jsonb)',
          [JSON.stringify(paperRow), JSON.stringify(questionRows)],
        );
        const row = rows[0];
        if (!row) return { ok: false, code: 'no_row', message: 'o banco não devolveu resultado' };
        return { ok: true, paperId: row.paper_id, loadedCount: row.loaded_count };
      } catch (error) {
        return { ok: false, ...describeWriteError(error) };
      }
    },
    close: () => client.end(),
  };
}
