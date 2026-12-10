import { z } from 'zod';
import type { DbClient } from '@/shared/supabase';
import { readPaperDetail, type StoredPaper } from '../data/questions-repository';
import { readExamBoards, type LoadResult } from '../data/reference-catalog';
import { MAX_EXCERPT_LENGTH, type OutdatedMark } from '../domain';
import { boardName } from './display';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type PaperDetailQuestion = {
  id: string;
  number: number | null;
  /** Up to 160 characters of the statement. */
  excerpt: string;
  annulled: boolean;
  outdated: OutdatedMark | null;
};

export type PaperDetail = {
  paper: StoredPaper & { examBoardName: string };
  totals: { questions: number; annulled: number; outdated: number };
  questions: ReadonlyArray<PaperDetailQuestion>;
  /** "Questão 42 marcada como desatualizada" after ?marked=, or the unmark message. */
  notice: string | null;
  /** ?mark=<questionId>: the question whose form is open (CA-68). */
  markingQuestionId: string | null;
  /** ?confirm=unmark&id=: the question whose unmark is being confirmed. */
  confirmUnmarkQuestionId: string | null;
};

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function excerpt(statement: string): string {
  const flat = statement.replace(/\s+/g, ' ').trim();
  return flat.length <= MAX_EXCERPT_LENGTH ? flat : `${flat.slice(0, MAX_EXCERPT_LENGTH - 1)}…`;
}

/** /questions/papers/[paperId] (CA-67): `value: null` = 404 (missing or malformed id). */
export async function getPaperDetail(
  client: DbClient,
  paperId: string,
  searchParams: Record<string, string | string[] | undefined> = {},
): Promise<LoadResult<PaperDetail | null>> {
  if (!z.uuid().safeParse(paperId).success) return { ok: true, value: null };
  const [detail, boards] = await Promise.all([
    readPaperDetail(client, paperId),
    readExamBoards(client),
  ]);
  if (!detail.ok) return detail;
  if (!boards.ok) return boards;
  if (detail.value === null) return { ok: true, value: null };

  const questions = detail.value.questions.map((question) => ({
    id: question.id,
    number: question.number,
    excerpt: excerpt(question.statement),
    annulled: question.annulled,
    outdated: question.outdated,
  }));
  const known = (id: string | undefined) => questions.find((question) => question.id === id);
  const marked = known(single(searchParams.marked));
  const unmarked = known(single(searchParams.unmarked));
  const label = (question: PaperDetailQuestion) =>
    question.number === null ? 'Questão' : `Questão ${question.number}`;

  return {
    ok: true,
    value: {
      paper: {
        ...detail.value.paper,
        examBoardName: boardName(
          new Map(boards.value.map((board) => [board.id, board.name])),
          detail.value.paper.examBoardId,
        ),
      },
      totals: {
        questions: questions.length,
        annulled: questions.filter((question) => question.annulled).length,
        outdated: questions.filter((question) => question.outdated !== null).length,
      },
      questions,
      notice: marked
        ? `${label(marked)} marcada como desatualizada`
        : unmarked
          ? `${label(unmarked)} não está mais marcada como desatualizada`
          : null,
      markingQuestionId: known(single(searchParams.mark))?.id ?? null,
      confirmUnmarkQuestionId:
        single(searchParams.confirm) === 'unmark'
          ? (known(single(searchParams.id))?.id ?? null)
          : null,
    },
  };
}
