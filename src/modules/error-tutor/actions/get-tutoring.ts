import type { DbClient } from '@/shared/supabase';
import { readPackQuestions } from '../data/tutoring-repository';
import {
  cardCheckKey,
  composeCardBack,
  composeOutdatedSnippet,
  validateErrorTutoring,
  type CardCitation,
  type ErrorTutoring,
  type PackedQuestion,
  type TutoringIssue,
  type ValidatedCard,
  type ValidatedItem,
  type ValidatedTutoring,
} from '../domain';
import { parseErrorTutoring } from './error-tutoring-schema';
import { getTutorAvailability } from './get-tutor-availability';
import { loadPack, type TutoringReference } from './pack';
import { readTutoringRequest } from './tutoring-request';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

type LoadResult<T> = { ok: true; value: T } | { ok: false; error: 'load_failed' };

export type TutoringPreviewCard = ValidatedCard & {
  /** Value of the card's checkbox (field "card"), checked by default (Q12). */
  checkKey: string;
  /** The back as it will be stored, with the source at the end (CA-4). */
  composedBack: string;
};

export type TutoringPreviewItem = Omit<ValidatedItem, 'cards'> & {
  statement: string;
  /** "Copiar para o arquivo da prova" text; null without an outdated suggestion or a paper (CA-20). */
  outdatedSnippet: string | null;
  cards: ReadonlyArray<TutoringPreviewCard>;
};

export type TutoringPreview = {
  /** Pack order. */
  items: ReadonlyArray<TutoringPreviewItem>;
  /** Every card of the preview; "Importar N cartões" starts at this N. */
  cardCount: number;
};

export type TutoringCheck =
  { ok: true; preview: TutoringPreview } | { ok: false; issues: ReadonlyArray<TutoringIssue> };

/** One question of an imported tutoring, read back from raw_response (CA-21). */
export type TutoringExplanationItem = {
  order: number;
  questionId: string;
  /** null when the question is no longer in the bank. */
  statement: string | null;
  format: PackedQuestion['format'];
  answerKey: string;
  whyCorrect: string;
  options: ValidatedItem['options'];
  exactPoint: string | null;
  sources: ReadonlyArray<CardCitation>;
  sourceUnknown: boolean;
  outdated: { reason: string; replacedBy: string } | null;
};

export type Tutoring =
  | { kind: 'unavailable'; message: string }
  | {
      kind: 'open';
      id: string;
      createdAt: Date;
      /** The pack to copy into Claude. */
      prompt: string;
      questionCount: number;
      /** The last text checked, to fill the textarea; null before the first "Conferir". */
      pastedResponse: string | null;
      /** The result of checking pastedResponse; null before the first "Conferir". */
      check: TutoringCheck | null;
    }
  | {
      kind: 'imported';
      id: string;
      createdAt: Date;
      importedAt: Date | null;
      items: ReadonlyArray<TutoringExplanationItem>;
    }
  | { kind: 'discarded'; id: string; createdAt: Date };

function toPreview(
  validated: ValidatedTutoring,
  pack: ReadonlyArray<PackedQuestion>,
  now: Date,
): TutoringPreview {
  const byId = new Map(pack.map((question) => [question.id, question]));
  const items = validated.items.map((item): TutoringPreviewItem => {
    const question = byId.get(item.questionId);
    return {
      ...item,
      statement: question?.statement ?? '',
      outdatedSnippet:
        item.outdated === null || question === undefined
          ? null
          : composeOutdatedSnippet(question, item.outdated, now),
      cards: item.cards.map((card) => ({
        ...card,
        checkKey: cardCheckKey(item.questionId, card.index),
        composedBack: composeCardBack(card),
      })),
    };
  });
  return { items, cardCount: items.reduce((sum, item) => sum + item.cards.length, 0) };
}

async function checkResponse(
  client: DbClient,
  userId: string,
  reference: TutoringReference,
  raw: string,
  now: Date,
): Promise<LoadResult<TutoringCheck>> {
  const parsed = parseErrorTutoring(raw);
  if (!parsed.ok) return { ok: true, value: { ok: false, issues: parsed.issues } };
  const pack = await loadPack(client, userId, reference);
  if (!pack.ok) return pack;
  const validated = validateErrorTutoring(parsed.value, pack.value);
  if (!validated.ok) return { ok: true, value: { ok: false, issues: validated.issues } };
  return { ok: true, value: { ok: true, preview: toPreview(validated.value, pack.value, now) } };
}

function trimmedCitations(item: ErrorTutoring['items'][number]): CardCitation[] {
  return item.sources.map((source) => ({
    text: source.citation.trim(),
    certainty: source.certainty,
  }));
}

async function readExplanations(
  client: DbClient,
  reference: TutoringReference,
  raw: string | null,
): Promise<LoadResult<TutoringExplanationItem[]>> {
  const parsed = raw === null ? null : parseErrorTutoring(raw);
  if (parsed === null || !parsed.ok) {
    console.error('getTutoring: imported tutoring without a valid raw_response');
    return { ok: true, value: [] };
  }
  const questions = await readPackQuestions(client, reference.questionIds);
  if (!questions.ok) return questions;
  const statements = new Map(questions.value.map((facts) => [facts.id, facts.statement]));
  const items = parsed.value.items.flatMap((item): TutoringExplanationItem[] => {
    const position = reference.questionIds.indexOf(item.question_id);
    if (position === -1) return [];
    const outdated = item.outdated_suggestion;
    return [
      {
        order: position + 1,
        questionId: item.question_id,
        statement: statements.get(item.question_id) ?? null,
        // Taken from the response, validated at import, so it survives the question leaving the bank.
        format: item.true_false === null ? 'multiple_choice' : 'true_false',
        answerKey:
          item.true_false?.key ??
          item.options?.find((option) => option.verdict === 'correct')?.letter ??
          '',
        whyCorrect: item.why_correct.trim(),
        options: item.options,
        exactPoint: item.true_false?.exact_point.trim() ?? null,
        sources: trimmedCitations(item),
        sourceUnknown: item.source_unknown,
        outdated: outdated && {
          reason: outdated.reason.trim(),
          replacedBy: outdated.replaced_by.trim(),
        },
      },
    ];
  });
  return { ok: true, value: items.sort((a, b) => a.order - b.order) };
}

/**
 * /questions/tutor/[requestId] (CA-13, CA-14, CA-19 to CA-21). `value: null` is the 404: missing,
 * another user's or not an error tutoring. An open request with a response carries the check of
 * that response, so the preview survives a reload and works without JavaScript.
 */
export async function getTutoring(
  client: DbClient,
  userId: string,
  requestId: string,
  now: Date,
): Promise<LoadResult<Tutoring | null>> {
  const availability = await getTutorAvailability(client, userId);
  if (!availability.ok) return availability;
  if (!availability.value.available) {
    return { ok: true, value: { kind: 'unavailable', message: availability.value.message } };
  }

  const read = await readTutoringRequest(client, requestId);
  if (!read.ok) {
    return read.error === 'not_found'
      ? { ok: true, value: null }
      : { ok: false, error: 'load_failed' };
  }
  const { request, reference } = read;

  switch (request.status) {
    case 'discarded':
      return {
        ok: true,
        value: { kind: 'discarded', id: request.id, createdAt: request.createdAt },
      };
    case 'imported': {
      const items = await readExplanations(client, reference, request.rawResponse);
      if (!items.ok) return items;
      return {
        ok: true,
        value: {
          kind: 'imported',
          id: request.id,
          createdAt: request.createdAt,
          importedAt: request.importedAt,
          items: items.value,
        },
      };
    }
    case 'awaiting_response': {
      const check =
        request.rawResponse === null
          ? null
          : await checkResponse(client, userId, reference, request.rawResponse, now);
      if (check !== null && !check.ok) return check;
      return {
        ok: true,
        value: {
          kind: 'open',
          id: request.id,
          createdAt: request.createdAt,
          prompt: request.prompt,
          questionCount: reference.questionIds.length,
          pastedResponse: request.rawResponse,
          check: check?.value ?? null,
        },
      };
    }
  }
}
