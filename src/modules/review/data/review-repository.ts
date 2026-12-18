import type { DbClient, Json } from '@/shared/supabase';
import {
  DEFAULT_REVIEW_SETTINGS,
  type ConfidenceLevel,
  type ContentSource,
  type FinalPassMove,
  type FsrsCardState,
  type FsrsState,
  type NewQuestionCard,
  type QuestionCardFacts,
  type QuestionFormat,
  type QuestionOption,
  type RetentionCard,
  type ReviewLogEntry,
  type ReviewSettings,
  type StoredCard,
} from '../domain';

export type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };
export type WriteResult<T> = { ok: true; value: T } | { ok: false; error: 'write_failed' };

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;
const WRITE_FAILED = { ok: false, error: 'write_failed' } as const;
const PAGE_SIZE = 1000;
const WRITE_BLOCK = 500;

export type QuestionCardContent = {
  type: 'question';
  id: string;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  commentaryMd: string | null;
  commentarySource: ContentSource | null;
  source: ContentSource;
  reviewedAt: Date | null;
  number: number | null;
  paper: { examBoardId: string; examBoardName: string; agency: string; year: number } | null;
};

export type ConceptCardContent = { type: 'concept'; front: string; back: string };

export type CardContent = QuestionCardContent | ConceptCardContent;

export type LastAnswer = {
  answer: string | null;
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
  answeredAt: Date;
};

export type ReviewEventRow = {
  id: string;
  cardId: string;
  expectedLastReview: Date | null;
  card: FsrsCardState;
  log: ReviewLogEntry;
};

export type ReviewEventStatus = 'applied' | 'already_applied' | 'stale' | 'not_found';

const REVIEW_EVENT_STATUSES: ReadonlyArray<ReviewEventStatus> = [
  'applied',
  'already_applied',
  'stale',
  'not_found',
];

const FSRS_COLUMNS =
  'due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review';
const CARD_COLUMNS = `id, type, question_id, subtopic_id, suspended, created_at, ${FSRS_COLUMNS},
  questions(annulled, outdated_at)` as const;

type FsrsRow = {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
};

type QuestionFlags = { annulled: boolean; outdated_at: string | null };

type CardRow = FsrsRow & {
  id: string;
  type: 'question' | 'concept';
  question_id: string | null;
  subtopic_id: string | null;
  suspended: boolean;
  created_at: string;
  questions: QuestionFlags | null;
};

const FSRS_STATES: ReadonlyArray<FsrsState> = [0, 1, 2, 3];

function toFsrs(row: FsrsRow): FsrsCardState | null {
  const state = FSRS_STATES.find((candidate) => candidate === row.state);
  if (state === undefined) return null;
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsedDays: row.elapsed_days,
    scheduledDays: row.scheduled_days,
    learningSteps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state,
    lastReview: row.last_review === null ? null : new Date(row.last_review),
  };
}

function toQuestionFlags(row: QuestionFlags | null): StoredCard['question'] {
  return row && { annulled: row.annulled, outdated: row.outdated_at !== null };
}

function toStoredCard(row: CardRow): StoredCard | null {
  const fsrs = toFsrs(row);
  if (!fsrs) {
    console.error('review-repository: card with unexpected state', row.id);
    return null;
  }
  return {
    id: row.id,
    type: row.type,
    questionId: row.question_id,
    subtopicId: row.subtopic_id,
    suspended: row.suspended,
    createdAt: new Date(row.created_at),
    fsrs,
    question: toQuestionFlags(row.questions),
  };
}

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Reads every page of an ordered query; PostgREST cuts each response at its row limit. */
async function readAllPages<T>(page: (from: number, to: number) => Page<T>): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error || !data) {
      console.error('review-repository: page read failed', error);
      return null;
    }
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

async function guard<T, F>(name: string, failure: F, run: () => Promise<T | F>): Promise<T | F> {
  try {
    return await run();
  } catch (error) {
    console.error(`${name}: unexpected failure`, error);
    return failure;
  }
}

function read<T>(name: string, run: () => Promise<LoadResult<T>>): Promise<LoadResult<T>> {
  return guard(name, LOAD_FAILED, run);
}

/** Every card of the user; which ones are reviewable is the domain's decision. */
export function readReviewableCards(
  client: DbClient,
  userId: string,
): Promise<LoadResult<StoredCard[]>> {
  return read('readReviewableCards', async () => {
    const rows = await readAllPages((from, to) =>
      client.from('cards').select(CARD_COLUMNS).eq('user_id', userId).order('id').range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    const cards: StoredCard[] = [];
    for (const row of rows) {
      const card = toStoredCard(row);
      if (!card) return LOAD_FAILED;
      cards.push(card);
    }
    return { ok: true, value: cards };
  });
}

/** `value: null` when the card does not exist or is another user's (RLS). */
export function readCard(
  client: DbClient,
  userId: string,
  cardId: string,
): Promise<LoadResult<StoredCard | null>> {
  return read('readCard', async () => {
    const { data, error } = await client
      .from('cards')
      .select(CARD_COLUMNS)
      .eq('user_id', userId)
      .eq('id', cardId)
      .maybeSingle();
    if (error) {
      console.error('readCard: read failed', error);
      return LOAD_FAILED;
    }
    if (!data) return { ok: true, value: null };
    const card = toStoredCard(data);
    return card ? { ok: true, value: card } : LOAD_FAILED;
  });
}

/** Batches an `in` filter; a long id list would push the request URL past the gateway's limit. */
const ID_BLOCK = 100;

function idBlocks(ids: ReadonlyArray<string>): string[][] {
  const unique = [...new Set(ids)];
  const blocks: string[][] = [];
  for (let start = 0; start < unique.length; start += ID_BLOCK) {
    blocks.push(unique.slice(start, start + ID_BLOCK));
  }
  return blocks;
}

/** The user's cards among `ids`; a card that does not exist or is another user's is absent (RLS). */
export function readCards(
  client: DbClient,
  userId: string,
  ids: ReadonlyArray<string>,
): Promise<LoadResult<Map<string, StoredCard>>> {
  return read('readCards', async () => {
    const cards = new Map<string, StoredCard>();
    for (const block of idBlocks(ids)) {
      const { data, error } = await client
        .from('cards')
        .select(CARD_COLUMNS)
        .eq('user_id', userId)
        .in('id', block);
      if (error || !data) {
        console.error('readCards: read failed', error);
        return LOAD_FAILED;
      }
      for (const row of data) {
        const card = toStoredCard(row);
        if (!card) return LOAD_FAILED;
        cards.set(card.id, card);
      }
    }
    return { ok: true, value: cards };
  });
}

/** Which of `ids` are already review_logs rows the user can see (the event id is the log id). */
export function readExistingReviewLogIds(
  client: DbClient,
  ids: ReadonlyArray<string>,
): Promise<LoadResult<Set<string>>> {
  return read('readExistingReviewLogIds', async () => {
    const existing = new Set<string>();
    for (const block of idBlocks(ids)) {
      const { data, error } = await client.from('review_logs').select('id').in('id', block);
      if (error || !data) {
        console.error('readExistingReviewLogIds: read failed', error);
        return LOAD_FAILED;
      }
      for (const row of data) existing.add(row.id);
    }
    return { ok: true, value: existing };
  });
}

/** Logs of new cards rated since `since`, for the daily limit of new cards. */
export function readTodayNewLogs(
  client: DbClient,
  userId: string,
  since: Date,
): Promise<LoadResult<Array<{ state: FsrsState; reviewedAt: Date }>>> {
  return read('readTodayNewLogs', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('review_logs')
        .select('reviewed_at, cards!inner(user_id)')
        .eq('cards.user_id', userId)
        .eq('state', 0)
        .gte('reviewed_at', since.toISOString())
        .order('id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    return {
      ok: true,
      value: rows.map((row) => ({ state: 0 as const, reviewedAt: new Date(row.reviewed_at) })),
    };
  });
}

/** A user without a settings row reviews with the column defaults. */
export function readFsrsSettings(
  client: DbClient,
  userId: string,
): Promise<LoadResult<ReviewSettings>> {
  return read('readFsrsSettings', async () => {
    const { data, error } = await client
      .from('settings')
      .select('desired_retention, new_cards_per_day, target_exam_date')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('readFsrsSettings: read failed', error);
      return LOAD_FAILED;
    }
    return {
      ok: true,
      value: data
        ? {
            desiredRetention: data.desired_retention,
            newCardsPerDay: data.new_cards_per_day,
            examDate: data.target_exam_date,
          }
        : DEFAULT_REVIEW_SETTINGS,
    };
  });
}

const OPTION_LETTERS: ReadonlyArray<QuestionOption['letter']> = ['A', 'B', 'C', 'D', 'E'];

/** options is jsonb; anything that is not a list of {letter, text} is a broken row. */
function toOptions(value: Json | null): QuestionOption[] | null | 'invalid' {
  if (value === null) return null;
  if (!Array.isArray(value)) return 'invalid';
  const options: QuestionOption[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'invalid';
    const { text } = item;
    const letter = OPTION_LETTERS.find((candidate) => candidate === item.letter);
    if (letter === undefined || typeof text !== 'string') return 'invalid';
    options.push({ letter, text });
  }
  return options;
}

const CONTENT_COLUMNS = `id, type, front, back,
  questions(id, format, base_text, statement, options, answer_key, commentary_md,
    commentary_source, source, reviewed_at, number,
    papers(exam_board_id, agency, year, exam_boards(name)))` as const;

type ContentRow = {
  id: string;
  type: 'question' | 'concept';
  front: string | null;
  back: string | null;
  questions: {
    id: string;
    format: QuestionFormat;
    base_text: string | null;
    statement: string;
    options: Json | null;
    answer_key: string | null;
    commentary_md: string | null;
    commentary_source: ContentSource | null;
    source: ContentSource;
    reviewed_at: string | null;
    number: number | null;
    papers: {
      exam_board_id: string;
      agency: string;
      year: number;
      exam_boards: { name: string } | null;
    } | null;
  } | null;
};

/** null when a question card has no readable question: a broken row. */
function toCardContent(row: ContentRow): CardContent | null {
  if (row.type === 'concept') {
    return { type: 'concept', front: row.front ?? '', back: row.back ?? '' };
  }
  const question = row.questions;
  const options = question ? toOptions(question.options) : 'invalid';
  if (!question || options === 'invalid') {
    console.error('review-repository: question card without a readable question', row.id);
    return null;
  }
  const paper = question.papers;
  return {
    type: 'question',
    id: question.id,
    format: question.format,
    baseText: question.base_text,
    statement: question.statement,
    options,
    answerKey: question.answer_key,
    commentaryMd: question.commentary_md,
    commentarySource: question.commentary_source,
    source: question.source,
    reviewedAt: question.reviewed_at === null ? null : new Date(question.reviewed_at),
    number: question.number,
    paper: paper && {
      examBoardId: paper.exam_board_id,
      examBoardName: paper.exam_boards?.name ?? paper.exam_board_id,
      agency: paper.agency,
      year: paper.year,
    },
  };
}

/** Front and back of one card; `value: null` when it is gone. */
export function readCardContent(
  client: DbClient,
  userId: string,
  cardId: string,
): Promise<LoadResult<CardContent | null>> {
  return read<CardContent | null>('readCardContent', async () => {
    const { data, error } = await client
      .from('cards')
      .select(CONTENT_COLUMNS)
      .eq('user_id', userId)
      .eq('id', cardId)
      .maybeSingle();
    if (error) {
      console.error('readCardContent: read failed', error);
      return LOAD_FAILED;
    }
    if (!data) return { ok: true, value: null };
    const content = toCardContent(data);
    return content ? { ok: true, value: content } : LOAD_FAILED;
  });
}

/** Front and back of the user's cards among `ids`, by card id; a card that is gone is absent. */
export function readCardContents(
  client: DbClient,
  userId: string,
  ids: ReadonlyArray<string>,
): Promise<LoadResult<Map<string, CardContent>>> {
  return read('readCardContents', async () => {
    const contents = new Map<string, CardContent>();
    for (const block of idBlocks(ids)) {
      const { data, error } = await client
        .from('cards')
        .select(CONTENT_COLUMNS)
        .eq('user_id', userId)
        .in('id', block);
      if (error || !data) {
        console.error('readCardContents: read failed', error);
        return LOAD_FAILED;
      }
      for (const row of data) {
        const content = toCardContent(row);
        if (!content) return LOAD_FAILED;
        contents.set(row.id, content);
      }
    }
    return { ok: true, value: contents };
  });
}

/** The user's latest answer to the question, shown on the back of its card. */
export function readLastAnswer(
  client: DbClient,
  userId: string,
  questionId: string,
): Promise<LoadResult<LastAnswer | null>> {
  return read('readLastAnswer', async () => {
    const { data, error } = await client
      .from('answers')
      .select('answer, correct, confidence, answered_at')
      .eq('user_id', userId)
      .eq('question_id', questionId)
      .order('answered_at', { ascending: false })
      .order('id')
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error('readLastAnswer: read failed', error);
      return LOAD_FAILED;
    }
    return {
      ok: true,
      value: data && {
        answer: data.answer,
        correct: data.correct,
        confidence: data.confidence,
        answeredAt: new Date(data.answered_at),
      },
    };
  });
}

/** The user's latest answer to each question among `questionIds`; unanswered ones are absent. */
export function readLastAnswers(
  client: DbClient,
  userId: string,
  questionIds: ReadonlyArray<string>,
): Promise<LoadResult<Map<string, LastAnswer>>> {
  return read('readLastAnswers', async () => {
    const latest = new Map<string, LastAnswer>();
    for (const block of idBlocks(questionIds)) {
      const rows = await readAllPages((from, to) =>
        client
          .from('answers')
          .select('question_id, answer, correct, confidence, answered_at')
          .eq('user_id', userId)
          .in('question_id', block)
          .order('answered_at', { ascending: false })
          .order('id')
          .range(from, to),
      );
      if (!rows) return LOAD_FAILED;
      for (const row of rows) {
        if (latest.has(row.question_id)) continue;
        latest.set(row.question_id, {
          answer: row.answer,
          correct: row.correct,
          confidence: row.confidence,
          answeredAt: new Date(row.answered_at),
        });
      }
    }
    return { ok: true, value: latest };
  });
}

/** Answered questions without a card (v_question_card_candidates). */
export function readCardCandidates(
  client: DbClient,
  userId: string,
): Promise<LoadResult<QuestionCardFacts[]>> {
  return read('readCardCandidates', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('v_question_card_candidates')
        .select(
          `question_id, wrong_count, blank_count, correct_guess_count, correct_doubt_count,
           correct_certain_count, last_answered_at, annulled, outdated, answer_key_status, source`,
        )
        .eq('user_id', userId)
        .order('question_id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    const candidates: QuestionCardFacts[] = [];
    for (const row of rows) {
      // The generator types the computed columns as nullable; max, count and "is not null" never
      // return null in this view, so these guards only narrow the types.
      if (row.last_answered_at === null) continue;
      candidates.push({
        questionId: row.question_id,
        source: row.source,
        annulled: row.annulled,
        outdated: row.outdated ?? false,
        answerKeyStatus: row.answer_key_status,
        hasCard: false,
        lastAnsweredAt: new Date(row.last_answered_at),
        wrongCount: row.wrong_count ?? 0,
        blankCount: row.blank_count ?? 0,
        correctGuessCount: row.correct_guess_count ?? 0,
        correctDoubtCount: row.correct_doubt_count ?? 0,
        correctCertainCount: row.correct_certain_count ?? 0,
      });
    }
    return { ok: true, value: candidates };
  });
}

/**
 * Inserts the cards, skipping the questions that already have one. created_at grows by one
 * millisecond per card so that new cards enter the queue in the order given (SPEC-023 CA-7).
 */
export function insertQuestionCards(
  client: DbClient,
  userId: string,
  cards: ReadonlyArray<NewQuestionCard>,
  createdAt: Date,
): Promise<WriteResult<number>> {
  return guard('insertQuestionCards', WRITE_FAILED, async () => {
    const rows = cards.map((card, index) => ({
      user_id: userId,
      type: 'question' as const,
      question_id: card.questionId,
      source: card.source,
      created_at: new Date(createdAt.getTime() + index).toISOString(),
    }));
    for (let start = 0; start < rows.length; start += WRITE_BLOCK) {
      const { error } = await client.from('cards').upsert(rows.slice(start, start + WRITE_BLOCK), {
        onConflict: 'user_id,question_id',
        ignoreDuplicates: true,
      });
      if (error) {
        console.error('insertQuestionCards: write failed', error);
        return WRITE_FAILED;
      }
    }
    return { ok: true, value: rows.length };
  });
}

/** When the user's card of the question was created; null when there is none. */
export function readQuestionCardCreatedAt(
  client: DbClient,
  userId: string,
  questionId: string,
): Promise<LoadResult<Date | null>> {
  return read('readQuestionCardCreatedAt', async () => {
    const { data, error } = await client
      .from('cards')
      .select('created_at')
      .eq('user_id', userId)
      .eq('question_id', questionId)
      .maybeSingle();
    if (error) {
      console.error('readQuestionCardCreatedAt: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: data && new Date(data.created_at) };
  });
}

function toEventJson(event: ReviewEventRow) {
  const { card, log } = event;
  return {
    id: event.id,
    card_id: event.cardId,
    expected_last_review: event.expectedLastReview?.toISOString() ?? null,
    card: {
      due: card.due.toISOString(),
      stability: card.stability,
      difficulty: card.difficulty,
      elapsed_days: card.elapsedDays,
      scheduled_days: card.scheduledDays,
      learning_steps: card.learningSteps,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state,
      last_review: card.lastReview?.toISOString() ?? null,
    },
    log: {
      rating: log.rating,
      state: log.state,
      due: log.due.toISOString(),
      stability: log.stability,
      difficulty: log.difficulty,
      elapsed_days: log.elapsedDays,
      last_elapsed_days: log.lastElapsedDays,
      scheduled_days: log.scheduledDays,
      learning_steps: log.learningSteps,
      reviewed_at: log.reviewedAt.toISOString(),
    },
  };
}

/** Writes the reviews in one transaction through apply_review_events (ADR-021). */
export function applyReviewEvents(
  client: DbClient,
  events: ReadonlyArray<ReviewEventRow>,
): Promise<WriteResult<Array<{ id: string; status: ReviewEventStatus }>>> {
  return guard('applyReviewEvents', WRITE_FAILED, async () => {
    const { data, error } = await client.rpc('apply_review_events', {
      p_events: events.map(toEventJson),
    });
    if (error || !data) {
      console.error('applyReviewEvents: write failed', error);
      return WRITE_FAILED;
    }
    const results: Array<{ id: string; status: ReviewEventStatus }> = [];
    for (const row of data) {
      const status = REVIEW_EVENT_STATUSES.find((candidate) => candidate === row.status);
      if (!status) {
        console.error('applyReviewEvents: unexpected status', row.status);
        return WRITE_FAILED;
      }
      results.push({ id: row.event_id, status });
    }
    return { ok: true, value: results };
  });
}

export type CardDueStatus = 'moved' | 'skipped';

const CARD_DUE_STATUSES: ReadonlyArray<CardDueStatus> = ['moved', 'skipped'];

/**
 * Brings card dues into the final stretch through set_card_dues (ADR-021), one transaction per
 * block; a card whose last_review or due changed since it was read is `skipped`.
 */
export function setCardDues(
  client: DbClient,
  moves: ReadonlyArray<FinalPassMove>,
): Promise<WriteResult<ReadonlyArray<{ cardId: string; status: CardDueStatus }>>> {
  return guard('setCardDues', WRITE_FAILED, async () => {
    const results: Array<{ cardId: string; status: CardDueStatus }> = [];
    for (let start = 0; start < moves.length; start += WRITE_BLOCK) {
      const block = moves.slice(start, start + WRITE_BLOCK).map((move) => ({
        card_id: move.cardId,
        expected_last_review: move.expectedLastReview?.toISOString() ?? null,
        expected_due: move.expectedDue.toISOString(),
        due: move.due.toISOString(),
      }));
      const { data, error } = await client.rpc('set_card_dues', { p_moves: block });
      if (error || !data) {
        console.error('setCardDues: write failed', error);
        return WRITE_FAILED;
      }
      for (const row of data) {
        const status = CARD_DUE_STATUSES.find((candidate) => candidate === row.status);
        if (!status) {
          console.error('setCardDues: unexpected status', row.status);
          return WRITE_FAILED;
        }
        results.push({ cardId: row.target_card_id, status });
      }
    }
    return { ok: true, value: results };
  });
}

/** Every reviewed card of the user with the topics it counts for. */
export function readRetentionCards(
  client: DbClient,
  userId: string,
): Promise<LoadResult<RetentionCard[]>> {
  return read('readRetentionCards', async () => {
    const rows = await readAllPages((from, to) =>
      client
        .from('cards')
        .select(
          `id, suspended, ${FSRS_COLUMNS},
           questions(annulled, outdated_at, question_topics(topic_id)), subtopics(topic_id)`,
        )
        .eq('user_id', userId)
        .gt('state', 0)
        .order('id')
        .range(from, to),
    );
    if (!rows) return LOAD_FAILED;
    const cards: RetentionCard[] = [];
    for (const row of rows) {
      const fsrs = toFsrs(row);
      if (!fsrs) {
        console.error('readRetentionCards: card with unexpected state', row.id);
        return LOAD_FAILED;
      }
      cards.push({
        suspended: row.suspended,
        question: toQuestionFlags(row.questions),
        fsrs,
        topicIds: row.questions
          ? row.questions.question_topics.map((topic) => topic.topic_id)
          : row.subtopics
            ? [row.subtopics.topic_id]
            : [],
      });
    }
    return { ok: true, value: cards };
  });
}
