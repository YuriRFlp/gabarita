import type { QuestionFormat, QuestionOption } from './question-types';

/** Bump with a data migration if the normalization below changes (SPEC-006 § 7, false duplicates). */
export const CONTENT_HASH_VERSION = 'v1';
export const CONTENT_HASH_PATTERN = /^v1:[0-9a-f]{64}$/;

function normalizeText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[  ]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

/**
 * Text whose SHA-256 is the question's content_hash: board, format, base text, statement and options,
 * normalized (NFC, \r\n → \n, NBSP → space, runs of spaces collapsed, trimmed). Answer key, annulled,
 * commentary and topics are left out on purpose, so a re-extraction that only fixes those is a duplicate.
 */
export function canonicalQuestionContent(question: {
  examBoardId: string;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
}): string {
  return JSON.stringify([
    question.examBoardId,
    question.format,
    question.baseText === null ? null : normalizeText(question.baseText),
    normalizeText(question.statement),
    question.options?.map((option) => [option.letter, normalizeText(option.text)]) ?? null,
  ]);
}

/** content_hash column value from the hex SHA-256 computed in actions/ (sha256Hex). */
export function formatContentHash(sha256Hex: string): string {
  return `${CONTENT_HASH_VERSION}:${sha256Hex}`;
}
