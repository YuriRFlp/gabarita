import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseExamPaperFile } from '../../src/modules/questions/actions/exam-paper-file-schema.ts';
import type { ExamPaperFile } from '../../src/modules/questions/domain/exam-paper-file.ts';
import type { ImportContext } from '../../src/modules/questions/domain/question-types.ts';

// Fictitious papers P1 and P2 of SPEC-022 § 4 (ADR-025).
export const P1_ID = 'trt-99-2024-analista-ti';
export const P2_ID = 'trf-99-2024-analista-ti';
export const EXAM_PAPERS_BANK = fileURLToPath(
  new URL('../fixtures/question-bank', import.meta.url),
);
export const LOAD_NOW = new Date('2026-12-11T12:00:00-03:00');

export function rawPaper(id: string): string {
  return readFileSync(`${EXAM_PAPERS_BANK}/papers/${id}.json`, 'utf8');
}

type RawQuestion = Record<string, unknown> & { topics: Array<Record<string, unknown>> };
export type RawPaper = Record<string, unknown> & {
  questions: RawQuestion[];
  stimuli: Array<Record<string, unknown>>;
};

/** A fresh mutable copy on every call. */
export function paperJson(id: string): RawPaper {
  return JSON.parse(rawPaper(id)) as RawPaper;
}

export function paperFile(id: string, change: (json: RawPaper) => void = () => {}): ExamPaperFile {
  const json = paperJson(id);
  change(json);
  const parsed = parseExamPaperFile(JSON.stringify(json));
  if (!parsed.ok) throw new Error(`Invalid fixture: ${parsed.messages.join('; ')}`);
  return parsed.file;
}

export function paperTexts(id: string): string[] {
  const file = paperFile(id);
  return [
    ...file.stimuli.flatMap((stimulus) => [stimulus.title ?? '', stimulus.text]),
    ...file.questions.flatMap((question) => [
      question.statement,
      question.command ?? '',
      ...(question.options?.map((option) => option.text) ?? []),
    ]),
  ].filter((text) => text !== '');
}

export function loadContext(): ImportContext {
  const topic = (id: string, category: 'specific' | 'general', subtopics: string[] = []) => ({
    id,
    category,
    subtopics: subtopics.map((name, index) => ({ id: `${id}-${index + 1}`, name })),
  });
  return {
    examBoards: [
      { id: 'fcc', defaultFormat: 'multiple_choice' },
      { id: 'cebraspe', defaultFormat: 'true_false' },
    ],
    exams: [{ id: 'trt99', examBoardId: 'fcc', year: 2024, court: 'TRT-99 (XX)' }],
    topics: [
      topic('banco_dados', 'specific', ['normalização', 'SQL DDL/DML/DCL']),
      topic('redes', 'specific'),
      topic('seg_infra', 'specific'),
      topic('portugues', 'general'),
      topic('raciocinio_logico', 'general'),
    ],
  };
}
