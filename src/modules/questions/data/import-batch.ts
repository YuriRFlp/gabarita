import type { DbClient } from '@/shared/supabase';
import type { BatchPaper, ContentSource, ValidQuestion } from '../domain';

export type ImportBatchResult =
  | { ok: true; paperId: string | null; importedCount: number }
  | {
      ok: false;
      error: 'request_not_open' | 'duplicate_content' | 'paper_exists' | 'write_failed';
    };

export type ImportBatchQuestion = ValidQuestion & {
  contentHash: string;
  source: ContentSource;
  examBoardId: string;
  commentarySource: ContentSource | null;
  /** Midnight of the outdated mark's markedOn in America/Sao_Paulo; null when not outdated. */
  outdatedAt: Date | null;
};

type DbError = { code?: string; message?: string; details?: string };

const PAPER_UNIQUE = 'papers_exam_board_id_agency_year_position_key';
const CONTENT_HASH_UNIQUE = 'questions_content_hash_key';

function translate(error: DbError): ImportBatchResult {
  if (error.code === 'GB001') return { ok: false, error: 'request_not_open' };
  if (error.code === '23505') {
    const text = `${error.message ?? ''} ${error.details ?? ''}`;
    if (text.includes(PAPER_UNIQUE)) return { ok: false, error: 'paper_exists' };
    if (text.includes(CONTENT_HASH_UNIQUE)) return { ok: false, error: 'duplicate_content' };
  }
  console.error('importQuestionBatch: write failed', error);
  return { ok: false, error: 'write_failed' };
}

/** Row shape shared by import_question_batch and load_exam_paper. */
export function toPaperRow(paper: BatchPaper, sourceKey: string | null) {
  return {
    ...(sourceKey === null ? {} : { source_key: sourceKey }),
    exam_board_id: paper.examBoardId,
    agency: paper.agency,
    agency_kind: paper.agencyKind,
    year: paper.year,
    position: paper.position,
    exam_id: paper.examId,
    source_url: paper.sourceUrl,
    answer_key_status: paper.answerKeyStatus,
  };
}

function questionJson(question: ImportBatchQuestion) {
  return {
    number: question.number,
    exam_board_id: question.examBoardId,
    format: question.format,
    base_text: question.baseText,
    statement: question.statement,
    options:
      question.options?.map((option) => ({ letter: option.letter, text: option.text })) ?? null,
    answer_key: question.answerKey,
    commentary_md: question.commentaryMd,
    commentary_source: question.commentarySource,
    source: question.source,
    annulled: question.annulled,
    content_hash: question.contentHash,
    outdated_reason: question.outdated?.reason ?? null,
    outdated_replaced_by: question.outdated?.replacedBy ?? null,
    outdated_at: question.outdatedAt?.toISOString() ?? null,
    topics: question.topics.map((topic) => ({
      topic_id: topic.topicId,
      subtopic_id: topic.subtopicId,
    })),
  };
}

export function toQuestionRows(questions: ReadonlyArray<ImportBatchQuestion>) {
  return questions.map(questionJson);
}

/** Writes the whole batch in one transaction through import_question_batch (ADR-021). */
export async function importQuestionBatch(
  client: DbClient,
  input: {
    aiRequestId: string;
    /** null for generated questions. */
    paper: BatchPaper | null;
    questions: ReadonlyArray<ImportBatchQuestion>;
  },
): Promise<ImportBatchResult> {
  try {
    const { data, error } = await client.rpc('import_question_batch', {
      p_ai_request_id: input.aiRequestId,
      // The generated type marks p_paper as Json; SQL null is what "no paper" means to the function.
      p_paper: input.paper === null ? null : toPaperRow(input.paper, null),
      p_questions: toQuestionRows(input.questions),
    });
    if (error) return translate(error);
    const row = data?.[0];
    if (!row) {
      console.error('importQuestionBatch: no result row');
      return { ok: false, error: 'write_failed' };
    }
    return { ok: true, paperId: row.paper_id, importedCount: row.imported_count };
  } catch (error) {
    console.error('importQuestionBatch: unexpected failure', error);
    return { ok: false, error: 'write_failed' };
  }
}
