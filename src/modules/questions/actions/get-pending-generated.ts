import type { DbClient } from '@/shared/supabase';
import { readPendingGenerated } from '../data/questions-repository';
import { readReferenceCatalog, type LoadResult } from '../data/reference-catalog';
import type { QuestionFormat, QuestionOption } from '../domain';
import { boardName, topicRefs, type TopicRef } from './display';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type PendingGeneratedQuestion = {
  id: string;
  examBoardId: string;
  examBoardName: string;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  commentaryMd: string | null;
  createdAt: Date;
  topics: ReadonlyArray<TopicRef>;
};

/** "Inéditas para revisar" (CA-26): AI questions without reviewed_at, oldest first. */
export async function getPendingGenerated(
  client: DbClient,
): Promise<LoadResult<ReadonlyArray<PendingGeneratedQuestion>>> {
  const [pending, catalog] = await Promise.all([
    readPendingGenerated(client),
    readReferenceCatalog(client),
  ]);
  if (!pending.ok) return pending;
  if (!catalog.ok) return catalog;
  return {
    ok: true,
    value: pending.value.map((question) => ({
      id: question.id,
      examBoardId: question.examBoardId,
      examBoardName: boardName(catalog.value.examBoardNames, question.examBoardId),
      format: question.format,
      baseText: question.baseText,
      statement: question.statement,
      options: question.options,
      answerKey: question.answerKey,
      commentaryMd: question.commentaryMd,
      createdAt: question.createdAt,
      topics: topicRefs(catalog.value, question.topics),
    })),
  };
}
