import { z } from 'zod';
import { listImportedAIRequests, listOpenAIRequests } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { MAX_TUTORING_QUESTIONS, type TutoringOutcome } from '../domain';
import { statementExcerpt } from './display';
import { getTutorAvailability } from './get-tutor-availability';
import { loadCandidates } from './load-candidates';
import { parseTutoringReference } from './pack';
import { tutoringHref } from './routes';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export const IMPORTED_TUTORINGS_LIMIT = 20;

export type TutoringSelectionEntry = {
  questionId: string;
  answerId: string;
  answeredAt: Date;
  outcome: TutoringOutcome;
  /** Up to 160 characters of the statement, with "…" when cut. */
  statementExcerpt: string;
  topicNames: ReadonlyArray<string>;
  /** Checked on arrival: the question of ?q= (CA-22). */
  checked: boolean;
};

export type TutoringRequestLink = { id: string; href: string; createdAt: Date };

export type ImportedTutoringLink = TutoringRequestLink & {
  importedAt: Date;
  questionCount: number;
};

export type TutoringSelection =
  | { kind: 'unavailable'; message: string }
  | {
      kind: 'ready';
      maxQuestions: number;
      /** Newest answer first (CA-8). */
      candidates: ReadonlyArray<TutoringSelectionEntry>;
      /** The question of ?q= already has an imported tutoring: "Esta questão já foi explicada em <data>." */
      explained: { questionId: string; importedAt: Date; href: string } | null;
      openRequests: ReadonlyArray<TutoringRequestLink>;
      /** The latest 20 imported tutorings, most recent first. */
      imported: ReadonlyArray<ImportedTutoringLink>;
    };

const questionParamSchema = z.uuid();

function questionParam(value: string | string[] | undefined): string | null {
  const parsed = questionParamSchema.safeParse(Array.isArray(value) ? value[0] : value);
  return parsed.success ? parsed.data : null;
}

/**
 * /questions/tutor (CA-10, CA-13, CA-22, CA-23): the user's candidates of the last 30 days, the
 * question of ?q= checked or reported as already explained, and the open and imported tutorings.
 */
export async function getTutoringSelection(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
  now: Date,
): Promise<{ ok: true; value: TutoringSelection } | { ok: false; error: 'load_failed' }> {
  const availability = await getTutorAvailability(client, userId);
  if (!availability.ok) return availability;
  if (!availability.value.available) {
    return { ok: true, value: { kind: 'unavailable', message: availability.value.message } };
  }

  const [read, open, imported] = await Promise.all([
    loadCandidates(client, userId, now),
    listOpenAIRequests(client, userId, ['error_tutoring']),
    listImportedAIRequests(client, userId, 'error_tutoring', IMPORTED_TUTORINGS_LIMIT),
  ]);
  if (!read.ok) return read;
  if (!open.ok) return open;
  if (!imported.ok) return imported;

  const asked = questionParam(searchParams.q);
  const tutoredAsked = asked === null ? undefined : read.value.tutored.get(asked);
  return {
    ok: true,
    value: {
      kind: 'ready',
      maxQuestions: MAX_TUTORING_QUESTIONS,
      candidates: read.value.candidates.map((candidate) => {
        const answer = read.value.answersById.get(candidate.answerId);
        return {
          ...candidate,
          statementExcerpt: statementExcerpt(answer?.statement ?? ''),
          topicNames: answer?.topicNames ?? [],
          checked: candidate.questionId === asked,
        };
      }),
      explained:
        asked === null || tutoredAsked === undefined
          ? null
          : {
              questionId: asked,
              importedAt: tutoredAsked.importedAt,
              href: tutoringHref(tutoredAsked.requestId),
            },
      openRequests: open.value.map((request) => ({
        id: request.id,
        href: tutoringHref(request.id),
        createdAt: request.createdAt,
      })),
      imported: imported.value.map((request) => ({
        id: request.id,
        href: tutoringHref(request.id),
        createdAt: request.createdAt,
        importedAt: request.importedAt,
        questionCount: parseTutoringReference(request.reference)?.questionIds.length ?? 0,
      })),
    },
  };
}
