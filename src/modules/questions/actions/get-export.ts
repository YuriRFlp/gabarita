import type { DbClient } from '@/shared/supabase';
import { readAllQuestions, readPapers, type StoredQuestion } from '../data/questions-repository';
import type { LoadResult } from '../data/reference-catalog';
import { calendarDate } from '../domain';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export const EXPORT_SCHEMA_VERSION = 1;

export type QuestionBankExport = { fileName: string; body: Record<string, unknown> };

/** The import JSON keys of one question (§ 5.5), plus its content_hash. */
function importShape(question: StoredQuestion) {
  return {
    format: question.format,
    base_text: question.baseText,
    statement: question.statement,
    options: question.options,
    answer_key: question.answerKey,
    topics: question.topics.map((topic) => ({
      topic_id: topic.topicId,
      subtopic: topic.subtopicName,
    })),
    commentary_md: question.commentaryMd,
    content_hash: question.contentHash,
  };
}

/**
 * GET /questions/export (CA-43): papers with their questions in the import format, plus the
 * questions without a paper (generated ones, with reviewed_at). Personal data (answers, external
 * results) stays out; the SPEC-002 backup covers it.
 */
export async function getExport(
  client: DbClient,
  now: Date,
): Promise<LoadResult<QuestionBankExport>> {
  const [papers, questions] = await Promise.all([readPapers(client), readAllQuestions(client)]);
  if (!papers.ok) return papers;
  if (!questions.ok) return questions;

  const byPaper = new Map<string, StoredQuestion[]>();
  const withoutPaper: StoredQuestion[] = [];
  for (const question of questions.value) {
    if (question.paperId === null) {
      withoutPaper.push(question);
      continue;
    }
    const list = byPaper.get(question.paperId) ?? [];
    list.push(question);
    byPaper.set(question.paperId, list);
  }

  const exportedPapers = [...papers.value].reverse().map((paper) => ({
    paper: {
      exam_board_id: paper.examBoardId,
      agency: paper.agency,
      agency_kind: paper.agencyKind,
      year: paper.year,
      position: paper.position,
      exam_id: paper.examId,
      source_url: paper.sourceUrl,
      answer_key_status: paper.answerKeyStatus,
      imported_at: paper.createdAt.toISOString(),
    },
    questions: (byPaper.get(paper.id) ?? [])
      .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
      .map((question) => ({
        number: question.number,
        ...importShape(question),
        annulled: question.annulled,
        outdated: question.outdated && {
          reason: question.outdated.reason,
          replaced_by: question.outdated.replacedBy,
          marked_on: calendarDate(question.outdated.markedAt),
        },
      })),
  }));

  return {
    ok: true,
    value: {
      fileName: `gabarita-questoes-${calendarDate(now)}.json`,
      body: {
        schema_version: EXPORT_SCHEMA_VERSION,
        exported_at: now.toISOString(),
        papers: exportedPapers,
        generated_questions: withoutPaper.map((question) => ({
          exam_board_id: question.examBoardId,
          source: question.source,
          ...importShape(question),
          reviewed_at: question.reviewedAt?.toISOString() ?? null,
          created_at: question.createdAt.toISOString(),
        })),
      },
    },
  };
}
