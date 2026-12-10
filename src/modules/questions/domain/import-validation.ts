import { canonicalQuestionContent } from './content-hash';
import { validateOutdatedMark } from './outdated';
import {
  OPTION_LETTERS,
  TRUE_FALSE_KEYS,
  type BatchQuestion,
  type BatchValidation,
  type GeneratedBatch,
  type GeneratedRequest,
  type ImportContext,
  type ImportIssue,
  type ImportWarning,
  type PaperBatch,
  type ValidQuestion,
} from './question-types';

export const MAX_TOPICS_PER_QUESTION = 3;
export const MIN_OPTIONS = 4;
export const MAX_OPTIONS = 5;

type QuestionCheck = {
  issues: ImportIssue[];
  warnings: ImportWarning[];
  topics: Array<{ topicId: string; subtopicId: string | null }>;
};

function displayNumber(question: BatchQuestion, index: number): number {
  return question.number ?? index + 1;
}

function checkKeyAndOptions(question: BatchQuestion, index: number): ImportIssue[] {
  const ref = { index, questionNumber: question.number };
  const issues: ImportIssue[] = [];
  let validKeys: ReadonlyArray<string>;

  if (question.format === 'true_false') {
    validKeys = TRUE_FALSE_KEYS;
    if (question.options !== null)
      issues.push({ kind: 'options_shape', format: question.format, ...ref });
  } else {
    const letters = question.options?.map((option) => option.letter) ?? [];
    const sequential = letters.every((letter, position) => letter === OPTION_LETTERS[position]);
    if (letters.length < MIN_OPTIONS || letters.length > MAX_OPTIONS || !sequential) {
      issues.push({ kind: 'options_shape', format: question.format, ...ref });
    }
    validKeys = letters;
  }

  if (question.annulled) {
    if (question.answerKey !== null) issues.push({ kind: 'annulled_with_key', ...ref });
  } else if (question.answerKey === null) {
    issues.push({ kind: 'missing_key', ...ref });
  } else if (!validKeys.includes(question.answerKey)) {
    issues.push({ kind: 'answer_key_format', format: question.format, ...ref });
  }
  return issues;
}

function checkTopics(question: BatchQuestion, index: number, ctx: ImportContext): QuestionCheck {
  const ref = { index, questionNumber: question.number };
  const check: QuestionCheck = { issues: [], warnings: [], topics: [] };
  const count = question.topics.length;
  if (count < 1 || count > MAX_TOPICS_PER_QUESTION)
    check.issues.push({ kind: 'topic_count', ...ref });
  if (new Set(question.topics.map((topic) => topic.topicId)).size < count) {
    check.issues.push({ kind: 'repeated_topic', ...ref });
  }

  for (const reference of question.topics) {
    const topic = ctx.topics.find((candidate) => candidate.id === reference.topicId);
    if (!topic) {
      check.issues.push({ kind: 'unknown_topic', topicId: reference.topicId, ...ref });
      continue;
    }
    if (topic.category === 'general') {
      check.issues.push({ kind: 'general_topic', topicId: topic.id, ...ref });
      continue;
    }
    if (reference.subtopicName === null) {
      check.topics.push({ topicId: topic.id, subtopicId: null });
      continue;
    }
    const subtopic = topic.subtopics.find((candidate) => candidate.name === reference.subtopicName);
    if (!subtopic) {
      check.issues.push({
        kind: 'unknown_subtopic',
        topicId: topic.id,
        name: reference.subtopicName,
        valid: topic.subtopics.map((candidate) => candidate.name),
        ...ref,
      });
      continue;
    }
    check.topics.push({ topicId: topic.id, subtopicId: subtopic.id });
  }

  if (count > 0 && question.topics.every((topic) => topic.subtopicName === null)) {
    check.warnings.push({ kind: 'no_subtopic', ...ref });
  }
  return check;
}

function checkOutdated(question: BatchQuestion, index: number, now: Date | null): ImportIssue[] {
  if (question.outdated === null) return [];
  if (now === null)
    return [
      { kind: 'unexpected_field', location: questionLocation(question, index), key: 'outdated' },
    ];
  const result = validateOutdatedMark(question.outdated, now);
  if (result.ok) return [];
  return result.issues.map((problem) => ({
    kind: 'outdated_mark',
    problem,
    index,
    questionNumber: question.number,
  }));
}

function questionLocation(question: BatchQuestion, index: number) {
  return { scope: 'question', index, questionNumber: question.number } as const;
}

function validateQuestions(
  questions: ReadonlyArray<BatchQuestion>,
  examBoardId: string,
  ctx: ImportContext,
  now: Date | null,
): { issues: ImportIssue[]; warnings: ImportWarning[]; valid: ValidQuestion[] } {
  const issues: ImportIssue[] = [];
  const warnings: ImportWarning[] = [];
  const valid: ValidQuestion[] = [];
  const board = ctx.examBoards.find((candidate) => candidate.id === examBoardId);
  const seen = new Map<string, number>();
  const duplicates: Array<ReadonlyArray<number>> = [];

  questions.forEach((question, index) => {
    const ref = { index, questionNumber: question.number };
    const topicCheck = checkTopics(question, index, ctx);
    issues.push(
      ...checkKeyAndOptions(question, index),
      ...topicCheck.issues,
      ...checkOutdated(question, index, now),
    );
    if (board && board.defaultFormat !== question.format) {
      warnings.push({ kind: 'format_differs_from_board', ...ref });
    }
    warnings.push(...topicCheck.warnings);

    const canonicalContent = canonicalQuestionContent({ examBoardId, ...question });
    const first = seen.get(canonicalContent);
    if (first === undefined) seen.set(canonicalContent, displayNumber(question, index));
    else duplicates.push([first, displayNumber(question, index)]);

    valid.push({ ...question, topics: topicCheck.topics, canonicalContent });
  });

  for (const numbers of duplicates) issues.push({ kind: 'duplicate_in_batch', numbers });
  return { issues, warnings, valid };
}

function checkNumbering(batch: PaperBatch, expectedCount: number): ImportIssue[] {
  const numbers = [
    ...batch.questions.flatMap((question) => (question.number === null ? [] : [question.number])),
    ...batch.skipped.map((skipped) => skipped.number),
  ];
  const issues: ImportIssue[] = [];
  const counts = new Map<number, number>();
  for (const number of numbers) counts.set(number, (counts.get(number) ?? 0) + 1);

  const repeated = [...counts].filter(([, count]) => count > 1).map(([number]) => number);
  if (repeated.length > 0) {
    issues.push({ kind: 'numbering_repeated', repeated: repeated.sort((a, b) => a - b) });
  }

  if (counts.size > 0) {
    const sorted = [...counts.keys()].sort((a, b) => a - b);
    const missing: number[] = [];
    for (let number = sorted[0]!; number <= sorted[sorted.length - 1]!; number += 1) {
      if (!counts.has(number)) missing.push(number);
    }
    if (missing.length > 0) issues.push({ kind: 'numbering_gap', missing });
  }

  const found = batch.questions.length + batch.skipped.length;
  if (found !== expectedCount)
    issues.push({ kind: 'count_mismatch', expected: expectedCount, found });
  return issues;
}

function foldAgency(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/[\s-]+/g, '')
    .toLowerCase();
}

function checkPaper(
  batch: PaperBatch,
  ctx: ImportContext,
): { issues: ImportIssue[]; warnings: ImportWarning[] } {
  const { paper } = batch;
  const issues: ImportIssue[] = [];
  const warnings: ImportWarning[] = [];
  if (!ctx.examBoards.some((board) => board.id === paper.examBoardId)) {
    issues.push({ kind: 'unknown_exam_board' });
  }

  if (paper.examId !== null) {
    const exam = ctx.exams.find((candidate) => candidate.id === paper.examId);
    if (!exam) issues.push({ kind: 'unknown_exam' });
    else if (exam.examBoardId !== paper.examBoardId || exam.year !== paper.year) {
      issues.push({ kind: 'exam_mismatch' });
    }
    if (paper.agencyKind === 'other') issues.push({ kind: 'exam_requires_court' });
  } else {
    const agency = foldAgency(paper.agency);
    const exam = ctx.exams.find(
      (candidate) => candidate.year === paper.year && foldAgency(candidate.court) === agency,
    );
    if (exam)
      warnings.push({ kind: 'possible_exam', examId: exam.id, court: exam.court, year: exam.year });
  }
  return { issues, warnings };
}

/**
 * Coherence of a pasted paper extraction (shape is Zod's job in actions/): key × format × options,
 * annulled, numbering and count (questions + skipped), topics, linked exam, duplicates in the batch
 * and the outdated mark, whose date is judged against `now` in America/Sao_Paulo (CA-4 to CA-9, CA-61).
 */
export function validatePaperBatch(
  batch: PaperBatch,
  expectedCount: number,
  ctx: ImportContext,
  now: Date,
): BatchValidation {
  const paperCheck = checkPaper(batch, ctx);
  const questionCheck = validateQuestions(batch.questions, batch.paper.examBoardId, ctx, now);
  const issues = [
    ...paperCheck.issues,
    ...questionCheck.issues,
    ...checkNumbering(batch, expectedCount),
  ];
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    questions: questionCheck.valid,
    warnings: [...paperCheck.warnings, ...questionCheck.warnings],
  };
}

/** Generated questions: the same per-question rules plus the requested count, format and topic (CA-24). */
export function validateGeneratedBatch(
  batch: GeneratedBatch,
  request: GeneratedRequest,
  ctx: ImportContext,
): BatchValidation {
  const questionCheck = validateQuestions(batch.questions, request.examBoardId, ctx, null);
  const issues: ImportIssue[] = [];
  batch.questions.forEach((question, index) => {
    const ref = { index, questionNumber: question.number };
    if (question.format !== request.format)
      issues.push({ kind: 'generated_mismatch', field: 'format', ...ref });
    if (!question.topics.some((topic) => topic.topicId === request.topicId)) {
      issues.push({ kind: 'generated_mismatch', field: 'topic', ...ref });
    }
  });
  issues.push(...questionCheck.issues);
  if (batch.questions.length !== request.quantity) {
    issues.push({
      kind: 'generated_count',
      expected: request.quantity,
      found: batch.questions.length,
    });
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, questions: questionCheck.valid, warnings: questionCheck.warnings };
}
