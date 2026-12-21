import type { ConfidenceLevel, QuestionOption } from '@/modules/questions';
import type { ConceptCardDraft } from '@/modules/review';
import type { DbClient, Json } from '@/shared/supabase';
import {
  subtopicKey,
  type PackedQuestion,
  type SubtopicIndex,
  type TutoringAnswer,
} from '../domain';

export type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;
const PAGE_SIZE = 1000;
const OPTION_LETTERS: ReadonlyArray<string> = ['A', 'B', 'C', 'D', 'E'];

/** An answer with what the tutor needs from its question: the facts that qualify it and the list labels. */
export type TutoringAnswerRow = TutoringAnswer & {
  /** The marked letter; null for a blank. */
  answer: string | null;
  statement: string;
  topicNames: ReadonlyArray<string>;
};

/** A question as packed for the skill, before the order and the user's answer are attached. */
export type PackQuestionFacts = Omit<PackedQuestion, 'order' | 'outcome' | 'answer'>;

/** When and in which request a question got its imported tutoring (the latest one). */
export type TutoredQuestion = { requestId: string; importedAt: Date };

const ANSWER_COLUMNS = `id, question_id, answer, correct, confidence, answered_at,
  questions!inner(statement, annulled, outdated_at, papers(answer_key_status),
    question_topics(topics(name, sort_order)))`;

type AnswerRow = {
  id: string;
  question_id: string;
  answer: string | null;
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
  answered_at: string;
  questions: {
    statement: string;
    annulled: boolean;
    outdated_at: string | null;
    papers: { answer_key_status: 'preliminary' | 'final' } | null;
    question_topics: ReadonlyArray<{ topics: { name: string; sort_order: number } | null }>;
  };
};

function toAnswerRow(row: AnswerRow): TutoringAnswerRow {
  const question = row.questions;
  return {
    answerId: row.id,
    questionId: row.question_id,
    answeredAt: new Date(row.answered_at),
    correct: row.correct,
    confidence: row.confidence,
    question: {
      annulled: question.annulled,
      outdated: question.outdated_at !== null,
      preliminaryKey: question.papers?.answer_key_status === 'preliminary',
    },
    answer: row.answer,
    statement: question.statement,
    topicNames: question.question_topics
      .flatMap((link) => (link.topics ? [link.topics] : []))
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((topic) => topic.name),
  };
}

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Every page of an ordered query; PostgREST cuts each response at its row limit. */
async function readAllPages<T>(
  name: string,
  page: (from: number, to: number) => Page<T>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error || !data) {
      console.error(`${name}: page read failed`, error);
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

/**
 * The user's answers answered at or after `since` (newest first), or exactly the answers of
 * `answerIds`; another user's answers never come back (RLS and the user filter).
 */
export async function readTutoringAnswers(
  client: DbClient,
  userId: string,
  filter: { since: Date } | { answerIds: ReadonlyArray<string> },
): Promise<LoadResult<TutoringAnswerRow[]>> {
  return guard('readTutoringAnswers', async () => {
    if ('answerIds' in filter && filter.answerIds.length === 0) return { ok: true, value: [] };
    const rows = await readAllPages<AnswerRow>('readTutoringAnswers', (from, to) => {
      const query = client.from('answers').select(ANSWER_COLUMNS).eq('user_id', userId);
      const filtered =
        'since' in filter
          ? query.gte('answered_at', filter.since.toISOString())
          : query.in('id', [...filter.answerIds]);
      return filtered
        .order('answered_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);
    });
    if (rows === null) return LOAD_FAILED;
    return { ok: true, value: rows.map(toAnswerRow) };
  });
}

function questionIdsOf(reference: Json | null): string[] {
  if (typeof reference !== 'object' || reference === null || Array.isArray(reference)) return [];
  const ids = reference.question_ids;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

/** Questions of the user's imported error tutorings (reference.question_ids), with the latest import. */
export async function readTutoredQuestionIds(
  client: DbClient,
  userId: string,
): Promise<LoadResult<ReadonlyMap<string, TutoredQuestion>>> {
  return guard('readTutoredQuestionIds', async () => {
    const rows = await readAllPages('readTutoredQuestionIds', (from, to) =>
      client
        .from('ai_requests')
        .select('id, reference, created_at, imported_at')
        .eq('user_id', userId)
        .eq('type', 'error_tutoring')
        .eq('status', 'imported')
        .order('imported_at', { ascending: true, nullsFirst: true })
        .order('id')
        .range(from, to),
    );
    if (rows === null) return LOAD_FAILED;
    const tutored = new Map<string, TutoredQuestion>();
    for (const row of rows) {
      const importedAt = new Date(row.imported_at ?? row.created_at);
      for (const questionId of questionIdsOf(row.reference)) {
        tutored.set(questionId, { requestId: row.id, importedAt });
      }
    }
    return { ok: true, value: tutored };
  });
}

const PACK_COLUMNS = `id, number, format, base_text, statement, options, answer_key,
  exam_boards(name), papers(agency, year, position, source_key),
  question_topics(topic_id, subtopics(name), topics(name, sort_order, subtopics(name, sort_order)))`;

type PackRow = {
  id: string;
  number: number | null;
  format: PackedQuestion['format'];
  base_text: string | null;
  statement: string;
  options: Json | null;
  answer_key: string | null;
  exam_boards: { name: string } | null;
  papers: { agency: string; year: number; position: string; source_key: string | null } | null;
  question_topics: ReadonlyArray<{
    topic_id: string;
    subtopics: { name: string } | null;
    topics: {
      name: string;
      sort_order: number;
      subtopics: ReadonlyArray<{ name: string; sort_order: number }>;
    } | null;
  }>;
};

function isOptionLetter(value: unknown): value is QuestionOption['letter'] {
  return typeof value === 'string' && OPTION_LETTERS.includes(value);
}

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

function toPackFacts(row: PackRow): PackQuestionFacts | null {
  const options = toOptions(row.options);
  if (options === 'invalid' || row.answer_key === null || row.exam_boards === null) return null;
  const topics = row.question_topics
    .flatMap((link) => (link.topics ? [{ link, topic: link.topics }] : []))
    .sort((a, b) => a.topic.sort_order - b.topic.sort_order)
    .map(({ link, topic }) => ({
      topicId: link.topic_id,
      topicName: topic.name,
      classifiedSubtopic: link.subtopics?.name ?? null,
      subtopics: [...topic.subtopics]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((subtopic) => subtopic.name),
    }));
  return {
    id: row.id,
    examBoard: row.exam_boards.name,
    agency: row.papers?.agency ?? null,
    year: row.papers?.year ?? null,
    position: row.papers?.position ?? null,
    format: row.format,
    baseText: row.base_text,
    statement: row.statement,
    options,
    answerKey: row.answer_key,
    sourceKey: row.papers?.source_key ?? null,
    number: row.number,
    topics,
  };
}

/**
 * The questions of a pack with their topics and every subtopic of each topic. A missing question,
 * or one without an answer key or with broken options, is left out; the caller compares the ids.
 */
export async function readPackQuestions(
  client: DbClient,
  questionIds: ReadonlyArray<string>,
): Promise<LoadResult<PackQuestionFacts[]>> {
  return guard('readPackQuestions', async () => {
    if (questionIds.length === 0) return { ok: true, value: [] };
    const { data, error } = await client
      .from('questions')
      .select(PACK_COLUMNS)
      .in('id', [...questionIds]);
    if (error || !data) {
      console.error('readPackQuestions: read failed', error);
      return LOAD_FAILED;
    }
    const facts = data.flatMap((row) => {
      const question = toPackFacts(row);
      if (question === null) console.error('readPackQuestions: question not packable', row.id);
      return question === null ? [] : [question];
    });
    return { ok: true, value: facts };
  });
}

/** Subtopic ids of the topics, keyed by (topic, name): a name is unique only within its topic. */
export async function readSubtopicIndex(
  client: DbClient,
  topicIds: ReadonlyArray<string>,
): Promise<LoadResult<SubtopicIndex>> {
  return guard('readSubtopicIndex', async () => {
    if (topicIds.length === 0) return { ok: true, value: new Map() };
    const rows = await readAllPages('readSubtopicIndex', (from, to) =>
      client
        .from('subtopics')
        .select('id, topic_id, name')
        .in('topic_id', [...new Set(topicIds)])
        .order('id')
        .range(from, to),
    );
    if (rows === null) return LOAD_FAILED;
    return {
      ok: true,
      value: new Map(rows.map((row) => [subtopicKey(row.topic_id, row.name), row.id])),
    };
  });
}

export type ImportTutoringResult =
  { ok: true; created: number } | { ok: false; error: 'not_open' | 'write_failed' };

/** Writes the cards and closes the request in one transaction (import_error_tutoring, ADR-021). */
export async function importErrorTutoring(
  client: DbClient,
  requestId: string,
  cards: ReadonlyArray<ConceptCardDraft>,
): Promise<ImportTutoringResult> {
  try {
    const { data, error } = await client.rpc('import_error_tutoring', {
      p_ai_request_id: requestId,
      p_cards: cards.map((card) => ({
        subtopic_id: card.subtopicId,
        front: card.front,
        back: card.back,
      })),
    });
    if (error) {
      if (error.code === 'GB001') return { ok: false, error: 'not_open' };
      console.error('importErrorTutoring: write failed', error);
      return { ok: false, error: 'write_failed' };
    }
    return { ok: true, created: data };
  } catch (error) {
    console.error('importErrorTutoring: unexpected failure', error);
    return { ok: false, error: 'write_failed' };
  }
}
