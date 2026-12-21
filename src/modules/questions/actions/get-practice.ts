import { getQuestionCardStatus, type QuestionCardStatus } from '@/modules/review';
import { getStudyTarget } from '@/modules/settings';
import { getPriorityInputs, type PriorityInputs } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import {
  readAnswerWithQuestion,
  readCoverageRows,
  readPracticeCandidates,
  readQuestion,
  type StoredQuestion,
} from '../data/questions-repository';
import { readExamBoards, type ExamBoard, type LoadResult } from '../data/reference-catalog';
import {
  computeBoardPriority,
  filterPracticeCandidates,
  isEligibleContent,
  pickNextQuestion,
  rankTechnicalTopics,
  resolveDefaultPracticeFilter,
  seededRandom,
  type ConfidenceLevel,
  type PracticeFilter,
  type PracticeTopic,
  type QuestionFormat,
  type QuestionOption,
} from '../domain';
import { originLabel } from './display';
import {
  MIN_PRACTICE_YEAR,
  describePracticeQueryWarning,
  parsePracticeQuery,
  type PracticeQuery,
} from './practice-query-schema';
import { externalResultsRoute, practiceRoute, type PracticeUrlFilter } from './routes';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

/** The question as shown before answering: no key and no commentary reach the page. */
export type PracticeQuestion = {
  id: string;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  /** "FCC · TRT-99 · 2024 · questão 43" or "Questão inédita gerada por IA, revisada". */
  originLabel: string;
};

export type PracticeFeedback = PracticeQuestion & {
  answerId: string;
  result: 'correct' | 'wrong' | 'blank';
  answer: string | null;
  confidence: ConfidenceLevel | null;
  answerKey: string | null;
  commentaryMd: string | null;
  /** Show "Comentário gerado por IA" (CA-36). */
  commentaryByAI: boolean;
  /** Show "Gabarito preliminar: pode mudar após os recursos" (CA-65). */
  preliminaryKey: boolean;
  annulled: boolean;
  outdated: boolean;
  /** Which card notice the correction shows; null = none (SPEC-023 CA-5, CA-8). */
  cardStatus: QuestionCardStatus | null;
};

export type PracticeTopicChoice = { id: string; name: string; eligibleCount: number };

export type PracticeBoardOption = ExamBoard & { selected: boolean; boardPriority: number };

export type Practice =
  | {
      kind: 'choose_topic';
      /** Invalid URL parameters, ignored with a notice (CA-39). */
      warnings: ReadonlyArray<string>;
      /** Technical topics only, by priority, with their eligible question count (any board). */
      topics: ReadonlyArray<PracticeTopicChoice>;
    }
  | {
      kind: 'practice';
      warnings: ReadonlyArray<string>;
      topic: { id: string; name: string; courtOnly: boolean; recencyWindowYears: number | null };
      topics: ReadonlyArray<PracticeTopicChoice>;
      /** The filter in force (defaults resolved, rule d). */
      filter: PracticeFilter;
      /** The explicit URL filter, kept by "Próxima questão" and the answer form. */
      urlFilter: PracticeUrlFilter;
      examBoards: ReadonlyArray<PracticeBoardOption>;
      /** false when layer 2 was asked for a court_only topic: show the explanation (CA-29). */
      otherAgenciesApplied: boolean;
      courtOnlyNotice: boolean;
      effectiveSinceYear: number | null;
      counts: { inFilter: number; neverAnswered: number };
      /** null = empty filter (CA-38) or, with feedback, nothing to show next. */
      question: PracticeQuestion | null;
      /** ISO instant written into the answer form; time_sec is measured from it (CA-35). */
      shownAt: string;
      /** The correction of ?answer=, when it is the user's (CA-36). */
      feedback: PracticeFeedback | null;
      nextHref: string;
      /** Ways out of an empty filter (CA-38); null when the way does not apply. */
      emptyState: {
        widenToOtherAgenciesHref: string | null;
        allBoardsHref: string | null;
        removeYearCutHref: string | null;
        externalResultHref: string;
      };
    };

function toPracticeQuestion(
  names: ReadonlyMap<string, string>,
  question: StoredQuestion,
): PracticeQuestion {
  return {
    id: question.id,
    format: question.format,
    baseText: question.baseText,
    statement: question.statement,
    options: question.options,
    originLabel: originLabel(names, question),
  };
}

function toFeedback(
  names: ReadonlyMap<string, string>,
  answer: {
    id: string;
    answer: string | null;
    correct: boolean | null;
    confidence: ConfidenceLevel | null;
  },
  question: StoredQuestion,
  cardStatus: QuestionCardStatus | null,
): PracticeFeedback {
  return {
    ...toPracticeQuestion(names, question),
    answerId: answer.id,
    result: answer.correct === null ? 'blank' : answer.correct ? 'correct' : 'wrong',
    answer: answer.answer,
    confidence: answer.confidence,
    answerKey: question.answerKey,
    commentaryMd: question.commentaryMd,
    commentaryByAI:
      question.commentarySource === 'ai_manual' || question.commentarySource === 'ai_api',
    preliminaryKey: question.paper?.answerKeyStatus === 'preliminary',
    annulled: question.annulled,
    outdated: question.outdated !== null,
    cardStatus,
  };
}

async function topicChoices(
  client: DbClient,
  inputs: PriorityInputs,
): Promise<LoadResult<PracticeTopicChoice[]>> {
  const rows = await readCoverageRows(client);
  if (!rows.ok) return rows;
  const counts = new Map<string, number>();
  for (const row of rows.value) {
    if (isEligibleContent(row))
      counts.set(row.topicId, (counts.get(row.topicId) ?? 0) + row.questionCount);
  }
  return {
    ok: true,
    value: rankTechnicalTopics(inputs.topics, inputs).map((topic) => ({
      id: topic.id,
      name: topic.name,
      eligibleCount: counts.get(topic.id) ?? 0,
    })),
  };
}

function urlFilterOf(query: PracticeQuery, topicId: string): PracticeUrlFilter {
  return {
    topicId,
    ...(query.examBoardIds ? { examBoardIds: query.examBoardIds } : {}),
    ...(query.layer ? { layer: query.layer } : {}),
    ...(query.sinceYear !== undefined ? { sinceYear: query.sinceYear } : {}),
  };
}

/**
 * /questions/practice (CA-28 to CA-39, CA-65): parses the URL filter, resolves the defaults
 * (rule d), picks the next question (rule m) and, with ?answer=, reads the correction.
 * The default draw is seeded by what was already answered, so a reload (and the error answer of
 * the form without JavaScript) keeps the same question (CA-74). `random` is injectable for tests.
 */
export async function getPractice(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
  now: Date,
  random?: () => number,
): Promise<LoadResult<Practice>> {
  const [inputs, boards, target] = await Promise.all([
    getPriorityInputs(client, userId),
    readExamBoards(client),
    getStudyTarget(client, userId),
  ]);
  if (!inputs.ok) return inputs;
  if (!boards.ok) return boards;
  if (!target.ok) return target;

  const query = parsePracticeQuery(searchParams, {
    topics: inputs.value.topics,
    examBoardIds: boards.value.map((board) => board.id),
    now,
  });
  const warnings = query.warnings.map(describePracticeQueryWarning);
  const choices = await topicChoices(client, inputs.value);
  if (!choices.ok) return choices;

  const stored = inputs.value.topics.find((topic) => topic.id === query.topicId);
  if (!stored)
    return { ok: true, value: { kind: 'choose_topic', warnings, topics: choices.value } };
  const topic: PracticeTopic = {
    id: stored.id,
    category: stored.category,
    courtOnly: stored.courtOnly,
    recencyWindowYears: stored.recencyWindowYears,
  };

  const boardPriorities = new Map(
    boards.value.map((board) => [board.id, computeBoardPriority(topic.id, board.id, inputs.value)]),
  );
  const targetExam = inputs.value.exams.find(
    (exam) => exam.id === target.value.target.targetExamId,
  );
  const defaults = resolveDefaultPracticeFilter({
    topic,
    target: targetExam
      ? {
          examId: targetExam.id,
          examBoardId: targetExam.examBoardId,
          noticePublished: target.value.target.targetNoticePublished,
        }
      : null,
    boardPriorities,
  });
  const filter: PracticeFilter = {
    topicId: topic.id,
    examBoardIds: query.examBoardIds ?? defaults.examBoardIds,
    layer: query.layer ?? defaults.layer,
    sinceYear: query.sinceYear ?? defaults.sinceYear,
  };

  const [candidates, answered] = await Promise.all([
    readPracticeCandidates(client, userId, filter),
    query.answerId
      ? readAnswerWithQuestion(client, userId, query.answerId)
      : Promise.resolve({ ok: true as const, value: null }),
  ]);
  if (!candidates.ok) return candidates;
  if (!answered.ok) return answered;

  const filtered = filterPracticeCandidates(candidates.value, filter, topic, now);
  const names = new Map(boards.value.map((board) => [board.id, board.name]));
  let question: PracticeQuestion | null = null;
  if (!answered.value) {
    const lastAnswered = filtered.candidates.reduce(
      (latest, candidate) => Math.max(latest, candidate.lastAnsweredAt?.getTime() ?? 0),
      0,
    );
    const draw = random ?? seededRandom(`${userId}:${topic.id}:${lastAnswered}`);
    const next = pickNextQuestion(filtered.candidates, boardPriorities, draw);
    if (next) {
      const read = await readQuestion(client, next.questionId);
      if (!read.ok) return read;
      question = read.value && toPracticeQuestion(names, read.value);
    }
  }

  let feedback: PracticeFeedback | null = null;
  if (answered.value) {
    const { answer, question: stored } = answered.value;
    const cardStatus = await getQuestionCardStatus(client, userId, {
      question: {
        id: stored.id,
        source: stored.source,
        annulled: stored.annulled,
        outdated: stored.outdated !== null,
        answerKeyStatus: stored.paper?.answerKeyStatus ?? null,
      },
      answer,
    });
    feedback = toFeedback(names, answer, stored, cardStatus);
  }

  const urlFilter = urlFilterOf(query, topic.id);
  const canWiden = !topic.courtOnly && filter.layer === 'courts';
  const allBoardIds = boards.value.map((board) => board.id);
  const hasAllBoards = allBoardIds.every((id) => filter.examBoardIds.includes(id));
  return {
    ok: true,
    value: {
      kind: 'practice',
      warnings,
      topic: {
        id: topic.id,
        name: stored.name,
        courtOnly: topic.courtOnly,
        recencyWindowYears: topic.recencyWindowYears,
      },
      topics: choices.value,
      filter,
      urlFilter,
      examBoards: boards.value.map((board) => ({
        ...board,
        selected: filter.examBoardIds.includes(board.id),
        boardPriority: boardPriorities.get(board.id) ?? 0,
      })),
      otherAgenciesApplied: filtered.otherAgenciesApplied,
      courtOnlyNotice: filter.layer === 'all_agencies' && topic.courtOnly,
      effectiveSinceYear: filtered.effectiveSinceYear,
      counts: {
        inFilter: filtered.candidates.length,
        neverAnswered: filtered.candidates.filter((candidate) => candidate.lastAnsweredAt === null)
          .length,
      },
      question,
      shownAt: now.toISOString(),
      feedback,
      nextHref: practiceRoute(urlFilter),
      emptyState: {
        widenToOtherAgenciesHref: canWiden
          ? practiceRoute({ ...urlFilter, layer: 'all_agencies' })
          : null,
        allBoardsHref: hasAllBoards
          ? null
          : practiceRoute({ ...urlFilter, examBoardIds: allBoardIds }),
        removeYearCutHref:
          filtered.effectiveSinceYear !== null && filtered.effectiveSinceYear > MIN_PRACTICE_YEAR
            ? practiceRoute({ ...urlFilter, sinceYear: MIN_PRACTICE_YEAR })
            : null,
        externalResultHref: externalResultsRoute({ topicId: topic.id }),
      },
    },
  };
}
