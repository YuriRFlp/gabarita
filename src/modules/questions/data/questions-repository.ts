import type { DbClient, Json } from '@/shared/supabase';
import {
  AI_CONTENT_SOURCES,
  OPTION_LETTERS,
  type AgencyKind,
  type AnswerKeyStatus,
  type ConfidenceLevel,
  type ContentSource,
  type CoverageRow,
  type GradedAnswer,
  type OutdatedMark,
  type PracticeCandidate,
  type QuestionFormat,
  type QuestionOption,
} from '../domain';
import { LOAD_FAILED, type LoadResult } from './reference-catalog';

export type WriteResult = { ok: true } | { ok: false; error: 'write_failed' };
/** `changed: false` when no row matched the conditions (missing, or not in the expected state). */
export type ConditionalWriteResult =
  { ok: true; changed: boolean } | { ok: false; error: 'write_failed' };

const WRITE_FAILED = { ok: false, error: 'write_failed' } as const;
const PAGE_SIZE = 1000;
const HASH_BLOCK = 50;

export type StoredPaper = {
  id: string;
  examBoardId: string;
  agency: string;
  agencyKind: AgencyKind;
  year: number;
  position: string;
  examId: string | null;
  sourceUrl: string | null;
  answerKeyStatus: AnswerKeyStatus;
  createdAt: Date;
};

export type StoredQuestion = {
  id: string;
  paperId: string | null;
  number: number | null;
  examBoardId: string;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  annulled: boolean;
  commentaryMd: string | null;
  commentarySource: ContentSource | null;
  source: ContentSource;
  reviewedAt: Date | null;
  outdated: OutdatedMark | null;
  contentHash: string | null;
  createdAt: Date;
  topics: ReadonlyArray<{
    topicId: string;
    subtopicId: string | null;
    subtopicName: string | null;
  }>;
  paper: StoredPaper | null;
};

export type PaperSummary = StoredPaper & {
  questionCount: number;
  annulledCount: number;
  outdatedCount: number;
};

export type ExistingQuestion = {
  questionId: string;
  number: number | null;
  paper: { examBoardId: string; agency: string; year: number } | null;
};

export type StoredAnswer = {
  id: string;
  questionId: string;
  answer: string | null;
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
  timeSec: number | null;
  answeredAt: Date;
};

const PAPER_COLUMNS =
  'id, exam_board_id, agency, agency_kind, year, position, exam_id, source_url, answer_key_status, created_at';
const QUESTION_COLUMNS = `id, paper_id, number, exam_board_id, format, base_text, statement, options, answer_key,
  annulled, commentary_md, commentary_source, source, reviewed_at, outdated_reason, outdated_replaced_by,
  outdated_at, content_hash, created_at, question_topics(topic_id, subtopic_id, subtopics(name)),
  papers(${PAPER_COLUMNS})`;

type PaperRow = {
  id: string;
  exam_board_id: string;
  agency: string;
  agency_kind: AgencyKind;
  year: number;
  position: string;
  exam_id: string | null;
  source_url: string | null;
  answer_key_status: AnswerKeyStatus;
  created_at: string;
};

type QuestionRow = {
  id: string;
  paper_id: string | null;
  number: number | null;
  exam_board_id: string;
  format: QuestionFormat;
  base_text: string | null;
  statement: string;
  options: Json | null;
  answer_key: string | null;
  annulled: boolean;
  commentary_md: string | null;
  commentary_source: ContentSource | null;
  source: ContentSource;
  reviewed_at: string | null;
  outdated_reason: string | null;
  outdated_replaced_by: string | null;
  outdated_at: string | null;
  content_hash: string | null;
  created_at: string;
  question_topics: ReadonlyArray<{
    topic_id: string;
    subtopic_id: string | null;
    subtopics: { name: string } | null;
  }>;
  papers: PaperRow | null;
};

function toDate(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

function isOptionLetter(value: unknown): value is QuestionOption['letter'] {
  return OPTION_LETTERS.some((letter) => letter === value);
}

/** options is jsonb; anything that is not a list of {letter, text} is a broken row. */
function toOptions(value: Json | null): QuestionOption[] | null | 'invalid' {
  if (value === null) return null;
  if (!Array.isArray(value)) return 'invalid';
  const options: QuestionOption[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'invalid';
    const { letter, text } = item;
    if (!isOptionLetter(letter) || typeof text !== 'string') return 'invalid';
    options.push({ letter, text });
  }
  return options;
}

function toPaper(row: PaperRow): StoredPaper {
  return {
    id: row.id,
    examBoardId: row.exam_board_id,
    agency: row.agency,
    agencyKind: row.agency_kind,
    year: row.year,
    position: row.position,
    examId: row.exam_id,
    sourceUrl: row.source_url,
    answerKeyStatus: row.answer_key_status,
    createdAt: new Date(row.created_at),
  };
}

function toOutdated(row: QuestionRow): OutdatedMark | null {
  if (
    row.outdated_at === null ||
    row.outdated_reason === null ||
    row.outdated_replaced_by === null
  ) {
    return null;
  }
  return {
    reason: row.outdated_reason,
    replacedBy: row.outdated_replaced_by,
    markedAt: new Date(row.outdated_at),
  };
}

function toQuestion(row: QuestionRow): StoredQuestion | null {
  const options = toOptions(row.options);
  if (options === 'invalid') {
    console.error('questions-repository: question with malformed options', row.id);
    return null;
  }
  return {
    id: row.id,
    paperId: row.paper_id,
    number: row.number,
    examBoardId: row.exam_board_id,
    format: row.format,
    baseText: row.base_text,
    statement: row.statement,
    options,
    answerKey: row.answer_key,
    annulled: row.annulled,
    commentaryMd: row.commentary_md,
    commentarySource: row.commentary_source,
    source: row.source,
    reviewedAt: toDate(row.reviewed_at),
    outdated: toOutdated(row),
    contentHash: row.content_hash,
    createdAt: new Date(row.created_at),
    topics: row.question_topics.map((topic) => ({
      topicId: topic.topic_id,
      subtopicId: topic.subtopic_id,
      subtopicName: topic.subtopics?.name ?? null,
    })),
    paper: row.papers ? toPaper(row.papers) : null,
  };
}

function toQuestions(rows: ReadonlyArray<QuestionRow>): StoredQuestion[] | null {
  const questions: StoredQuestion[] = [];
  for (const row of rows) {
    const question = toQuestion(row);
    if (!question) return null;
    questions.push(question);
  }
  return questions;
}

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Reads every page of an ordered query; PostgREST cuts each response at its row limit. */
async function readAllPages<T>(page: (from: number, to: number) => Page<T>): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error || !data) {
      console.error('questions-repository: page read failed', error);
      return null;
    }
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

async function guard<T>(name: string, read: () => Promise<LoadResult<T>>): Promise<LoadResult<T>> {
  try {
    return await read();
  } catch (error) {
    console.error(`${name}: unexpected failure`, error);
    return LOAD_FAILED;
  }
}

/** Questions already stored with any of these content hashes, read in blocks of 50 (URL length). */
export function findExistingHashes(
  client: DbClient,
  hashes: ReadonlyArray<string>,
): Promise<LoadResult<Map<string, ExistingQuestion>>> {
  return guard('findExistingHashes', async () => {
    const found = new Map<string, ExistingQuestion>();
    const unique = [...new Set(hashes)];
    for (let start = 0; start < unique.length; start += HASH_BLOCK) {
      const { data, error } = await client
        .from('questions')
        .select('id, number, content_hash, papers(exam_board_id, agency, year)')
        .in('content_hash', unique.slice(start, start + HASH_BLOCK));
      if (error || !data) {
        console.error('findExistingHashes: read failed', error);
        return LOAD_FAILED;
      }
      for (const row of data) {
        if (row.content_hash === null) continue;
        found.set(row.content_hash, {
          questionId: row.id,
          number: row.number,
          paper: row.papers && {
            examBoardId: row.papers.exam_board_id,
            agency: row.papers.agency,
            year: row.papers.year,
          },
        });
      }
    }
    return { ok: true, value: found };
  });
}

/** The paper with this natural key (unique in papers), if already imported. */
export function findPaper(
  client: DbClient,
  key: { examBoardId: string; agency: string; year: number; position: string },
): Promise<LoadResult<StoredPaper | null>> {
  return guard('findPaper', async () => {
    const { data, error } = await client
      .from('papers')
      .select(PAPER_COLUMNS)
      .eq('exam_board_id', key.examBoardId)
      .eq('agency', key.agency)
      .eq('year', key.year)
      .eq('position', key.position)
      .maybeSingle();
    if (error) {
      console.error('findPaper: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: data ? toPaper(data) : null };
  });
}

/**
 * Every question of the topic and boards, with the user's latest answer instant; eligibility,
 * layer and recency are left to the domain (filterPracticeCandidates).
 */
export function readPracticeCandidates(
  client: DbClient,
  userId: string,
  filter: { topicId: string; examBoardIds: ReadonlyArray<string> },
): Promise<LoadResult<PracticeCandidate[]>> {
  return guard('readPracticeCandidates', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('questions')
        .select(
          `id, exam_board_id, source, annulled, reviewed_at, outdated_at, created_at,
           papers(year, agency_kind, answer_key_status),
           filter_topic:question_topics!inner(topic_id),
           question_topics(topic_id),
           answers(answered_at)`,
        )
        .eq('filter_topic.topic_id', filter.topicId)
        .in('exam_board_id', [...filter.examBoardIds])
        .eq('answers.user_id', userId)
        .order('answered_at', { referencedTable: 'answers', ascending: false })
        .limit(1, { referencedTable: 'answers' })
        .order('id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    return {
      ok: true,
      value: rows.map((row) => ({
        questionId: row.id,
        examBoardId: row.exam_board_id,
        source: row.source,
        annulled: row.annulled,
        reviewedAt: toDate(row.reviewed_at),
        outdatedAt: toDate(row.outdated_at),
        createdAt: new Date(row.created_at),
        paper: row.papers && {
          year: row.papers.year,
          agencyKind: row.papers.agency_kind,
          answerKeyStatus: row.papers.answer_key_status,
        },
        topicIds: row.question_topics.map((topic) => topic.topic_id),
        lastAnsweredAt: toDate(row.answers[0]?.answered_at ?? null),
      })),
    };
  });
}

/** `value: null` when the question does not exist. */
export function readQuestion(
  client: DbClient,
  questionId: string,
): Promise<LoadResult<StoredQuestion | null>> {
  return guard('readQuestion', async () => {
    const { data, error } = await client
      .from('questions')
      .select(QUESTION_COLUMNS)
      .eq('id', questionId)
      .maybeSingle();
    if (error) {
      console.error('readQuestion: read failed', error);
      return LOAD_FAILED;
    }
    if (!data) return { ok: true, value: null };
    const question = toQuestion(data);
    return question ? { ok: true, value: question } : LOAD_FAILED;
  });
}

/** A practice answer: never linked to a session or a mock exam (SPEC-006 CA-33). */
export async function insertAnswer(
  client: DbClient,
  userId: string,
  input: { questionId: string; graded: GradedAnswer; timeSec: number | null; answeredAt: Date },
): Promise<{ ok: true; id: string } | { ok: false; error: 'write_failed' }> {
  try {
    const { data, error } = await client
      .from('answers')
      .insert({
        user_id: userId,
        question_id: input.questionId,
        answer: input.graded.answer,
        correct: input.graded.correct,
        confidence: input.graded.confidence,
        time_sec: input.timeSec,
        answered_at: input.answeredAt.toISOString(),
        session_id: null,
        mock_exam_id: null,
      })
      .select('id')
      .single();
    if (error || !data) {
      console.error('insertAnswer: write failed', error);
      return WRITE_FAILED;
    }
    return { ok: true, id: data.id };
  } catch (error) {
    console.error('insertAnswer: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** The user's answer with its question; null when missing or another user's (RLS). */
export function readAnswerWithQuestion(
  client: DbClient,
  userId: string,
  answerId: string,
): Promise<LoadResult<{ answer: StoredAnswer; question: StoredQuestion } | null>> {
  return guard('readAnswerWithQuestion', async () => {
    const { data, error } = await client
      .from('answers')
      .select('id, question_id, answer, correct, confidence, time_sec, answered_at')
      .eq('id', answerId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('readAnswerWithQuestion: read failed', error);
      return LOAD_FAILED;
    }
    if (!data) return { ok: true, value: null };
    const question = await readQuestion(client, data.question_id);
    if (!question.ok) return question;
    if (!question.value) return { ok: true, value: null };
    return {
      ok: true,
      value: {
        answer: {
          id: data.id,
          questionId: data.question_id,
          answer: data.answer,
          correct: data.correct,
          confidence: data.confidence,
          timeSec: data.time_sec,
          answeredAt: new Date(data.answered_at),
        },
        question: question.value,
      },
    };
  });
}

/** AI questions not reviewed yet, oldest first (SPEC-006 CA-26). */
export function readPendingGenerated(client: DbClient): Promise<LoadResult<StoredQuestion[]>> {
  return guard('readPendingGenerated', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('questions')
        .select(QUESTION_COLUMNS)
        .in('source', [...AI_CONTENT_SOURCES])
        .is('reviewed_at', null)
        .order('created_at')
        .order('id')
        .range(from, to),
    );
    const questions = rows && toQuestions(rows);
    return questions ? { ok: true, value: questions } : LOAD_FAILED;
  });
}

export function countPendingGenerated(client: DbClient): Promise<LoadResult<number>> {
  return guard('countPendingGenerated', async () => {
    const { count, error } = await client
      .from('questions')
      .select('id', { count: 'exact', head: true })
      .in('source', [...AI_CONTENT_SOURCES])
      .is('reviewed_at', null);
    if (error || count === null) {
      console.error('countPendingGenerated: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: count };
  });
}

/** Sets reviewed_at only on an AI question still unreviewed (the action decides first, CA-27). */
export async function markReviewed(
  client: DbClient,
  questionId: string,
  now: Date,
): Promise<ConditionalWriteResult> {
  try {
    const { data, error } = await client
      .from('questions')
      .update({ reviewed_at: now.toISOString() })
      .eq('id', questionId)
      .in('source', [...AI_CONTENT_SOURCES])
      .is('reviewed_at', null)
      .select('id');
    if (error || !data) {
      console.error('markReviewed: write failed', error);
      return WRITE_FAILED;
    }
    return { ok: true, changed: data.length > 0 };
  } catch (error) {
    console.error('markReviewed: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** Deletes an unreviewed AI question; question_topics and answers go by cascade (CA-27). */
export async function deleteGenerated(
  client: DbClient,
  questionId: string,
): Promise<ConditionalWriteResult> {
  try {
    const { data, error } = await client
      .from('questions')
      .delete()
      .eq('id', questionId)
      .in('source', [...AI_CONTENT_SOURCES])
      .is('reviewed_at', null)
      .select('id');
    if (error || !data) {
      console.error('deleteGenerated: write failed', error);
      return WRITE_FAILED;
    }
    return { ok: true, changed: data.length > 0 };
  } catch (error) {
    console.error('deleteGenerated: unexpected failure', error);
    return WRITE_FAILED;
  }
}

/** Imported papers, newest first, with question, annulled and outdated counts (CA-42, CA-64). */
export function readPapers(client: DbClient): Promise<LoadResult<PaperSummary[]>> {
  return guard('readPapers', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('papers')
        .select(`${PAPER_COLUMNS}, questions(annulled, outdated_at)`)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    return {
      ok: true,
      value: rows.map((row) => ({
        ...toPaper(row),
        questionCount: row.questions.length,
        annulledCount: row.questions.filter((question) => question.annulled).length,
        outdatedCount: row.questions.filter((question) => question.outdated_at !== null).length,
      })),
    };
  });
}

/** Rows of v_question_coverage (only groups; the domain decides eligibility). */
export function readCoverageRows(client: DbClient): Promise<LoadResult<CoverageRow[]>> {
  return guard('readCoverageRows', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('v_question_coverage')
        .select(
          'topic_id, exam_board_id, agency_kind, source, annulled, reviewed, outdated, question_count',
        )
        .order('topic_id')
        .order('exam_board_id')
        .order('source')
        .order('agency_kind')
        .order('annulled')
        .order('reviewed')
        .order('outdated')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    return {
      ok: true,
      value: rows.map((row) => ({
        topicId: row.topic_id,
        examBoardId: row.exam_board_id,
        agencyKind: row.agency_kind,
        source: row.source,
        annulled: row.annulled,
        reviewed: row.reviewed ?? false,
        outdated: row.outdated ?? false,
        questionCount: row.question_count ?? 0,
      })),
    };
  });
}

/** One entry per stored question with the facts eligibility needs (distinct question count, CA-42). */
export function readQuestionFacts(
  client: DbClient,
): Promise<
  LoadResult<
    Array<{ source: ContentSource; annulled: boolean; reviewed: boolean; outdated: boolean }>
  >
> {
  return guard('readQuestionFacts', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('questions')
        .select('source, annulled, reviewed_at, outdated_at')
        .order('id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    return {
      ok: true,
      value: rows.map((row) => ({
        source: row.source,
        annulled: row.annulled,
        reviewed: row.reviewed_at !== null,
        outdated: row.outdated_at !== null,
      })),
    };
  });
}

/** Every stored question with its paper and topics, papers first by creation (export, CA-43). */
export function readAllQuestions(client: DbClient): Promise<LoadResult<StoredQuestion[]>> {
  return guard('readAllQuestions', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('questions')
        .select(QUESTION_COLUMNS)
        .order('created_at')
        .order('id')
        .range(from, to),
    );
    const questions = rows && toQuestions(rows);
    return questions ? { ok: true, value: questions } : LOAD_FAILED;
  });
}

/** `value: null` when the paper does not exist; questions in paper order (CA-67). */
export function readPaperDetail(
  client: DbClient,
  paperId: string,
): Promise<LoadResult<{ paper: StoredPaper; questions: StoredQuestion[] } | null>> {
  return guard('readPaperDetail', async () => {
    const paper = await client.from('papers').select(PAPER_COLUMNS).eq('id', paperId).maybeSingle();
    if (paper.error) {
      console.error('readPaperDetail: read failed', paper.error);
      return LOAD_FAILED;
    }
    if (!paper.data) return { ok: true, value: null };
    const rows = await readAllPages((from, to) =>
      client
        .from('questions')
        .select(QUESTION_COLUMNS)
        .eq('paper_id', paperId)
        .order('number')
        .order('id')
        .range(from, to),
    );
    const questions = rows && toQuestions(rows);
    if (!questions) return LOAD_FAILED;
    return { ok: true, value: { paper: toPaper(paper.data), questions } };
  });
}

/** Writes the three outdated columns together (questions_outdated_complete). */
export async function markOutdated(
  client: DbClient,
  questionId: string,
  mark: OutdatedMark,
): Promise<ConditionalWriteResult> {
  return updateOutdated(client, questionId, {
    outdated_reason: mark.reason,
    outdated_replaced_by: mark.replacedBy,
    outdated_at: mark.markedAt.toISOString(),
  });
}

export async function clearOutdated(
  client: DbClient,
  questionId: string,
): Promise<ConditionalWriteResult> {
  return updateOutdated(client, questionId, {
    outdated_reason: null,
    outdated_replaced_by: null,
    outdated_at: null,
  });
}

async function updateOutdated(
  client: DbClient,
  questionId: string,
  values: {
    outdated_reason: string | null;
    outdated_replaced_by: string | null;
    outdated_at: string | null;
  },
): Promise<ConditionalWriteResult> {
  try {
    const { data, error } = await client
      .from('questions')
      .update(values)
      .eq('id', questionId)
      .select('id');
    if (error || !data) {
      console.error('updateOutdated: write failed', error);
      return WRITE_FAILED;
    }
    return { ok: true, changed: data.length > 0 };
  } catch (error) {
    console.error('updateOutdated: unexpected failure', error);
    return WRITE_FAILED;
  }
}
