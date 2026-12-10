import { readAIMode, readAIRequest, type AIMode, type AIRequestStatus } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { readReferenceCatalog, type LoadResult } from '../data/reference-catalog';
import {
  describeIssues,
  describeWarning,
  hiddenIssuesSummary,
  type AgencyKind,
  type AnswerKeyStatus,
  type BatchOutdated,
  type GeneratedRequest,
  type QuestionFormat,
  type QuestionOption,
  type SkipReason,
} from '../domain';
import { boardName, formatDay, paperLabel, topicRefs, type TopicRef } from './display';
import {
  analyzeImportRequest,
  expectedCountOf,
  generatedRequestOf,
  isImportRequestType,
  type HashedQuestion,
  type ImportRequestType,
} from './import-analysis';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type PreviewQuestion = {
  /** Position in the pasted JSON (0-based). */
  index: number;
  number: number | null;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  annulled: boolean;
  commentaryMd: string | null;
  outdated: BatchOutdated | null;
  topics: ReadonlyArray<TopicRef>;
};

export type PaperPreview = {
  examBoardId: string;
  examBoardName: string;
  agency: string;
  agencyKind: AgencyKind;
  year: number;
  position: string;
  examId: string | null;
  sourceUrl: string;
  answerKeyStatus: AnswerKeyStatus;
};

export type ImportPreviewStage =
  /** Imported or discarded: no paste, no import; offer "Nova importação" (CA-21, CA-22). */
  | { stage: 'closed'; status: Exclude<AIRequestStatus, 'awaiting_response'> }
  /** Nothing pasted yet (or a paper extraction without the expected count). */
  | { stage: 'awaiting_response' }
  /** Shape or coherence problems: at most 20 lines, then the "e mais N problemas" summary (CA-12). */
  | { stage: 'invalid'; issues: ReadonlyArray<string>; hiddenSummary: string | null }
  | {
      stage: 'preview';
      /** Set when "Importar" must not be offered (CA-16, CA-17). */
      blockedMessage: string | null;
      paper: PaperPreview | null;
      generatedRequest: GeneratedRequest | null;
      counts: {
        /** Includes annulled ones (CA-15). */
        newQuestions: number;
        skipped: Readonly<Record<SkipReason, number>>;
        alreadyInBank: number;
        annulled: number;
        outdated: number;
      };
      /** "Questão 43: já no banco (prova FCC · TRT-99 · 2023, questão 12)". */
      alreadyInBank: ReadonlyArray<string>;
      warnings: ReadonlyArray<string>;
      /** Same sample on every reload, seeded by the request id (CA-18). */
      sample: ReadonlyArray<PreviewQuestion>;
      newQuestions: ReadonlyArray<PreviewQuestion>;
    };

export type ImportPreview = {
  aiMode: AIMode;
  request: {
    id: string;
    type: ImportRequestType;
    status: AIRequestStatus;
    prompt: string;
    createdAt: Date;
    /** Last pasted response, to refill the text area. */
    rawResponse: string | null;
    expectedCount: number | null;
    generatedRequest: GeneratedRequest | null;
  };
} & ImportPreviewStage;

function questionLabel(question: HashedQuestion): string {
  return question.number === null ? `Questão ${question.index + 1}` : `Questão ${question.number}`;
}

/**
 * Preview of an import request (CA-15 to CA-18, CA-62): `value: null` when the request does not
 * exist, belongs to another user or is not an import (the page answers 404).
 */
export async function getImportPreview(
  client: DbClient,
  userId: string,
  requestId: string,
  now: Date,
): Promise<LoadResult<ImportPreview | null>> {
  const [request, aiMode, catalog] = await Promise.all([
    readAIRequest(client, requestId),
    readAIMode(client, userId),
    readReferenceCatalog(client),
  ]);
  if (!request.ok) return request;
  if (!aiMode.ok) return aiMode;
  if (!catalog.ok) return catalog;
  if (request.value === null) return { ok: true, value: null };
  const { type } = request.value;
  if (!isImportRequestType(type)) return { ok: true, value: null };
  const stored = { ...request.value, type };

  const base = {
    aiMode: aiMode.value,
    request: {
      id: stored.id,
      type,
      status: stored.status,
      prompt: stored.prompt,
      createdAt: stored.createdAt,
      rawResponse: stored.rawResponse,
      expectedCount: expectedCountOf(stored),
      generatedRequest: type === 'questions' ? generatedRequestOf(stored) : null,
    },
  };
  if (stored.status !== 'awaiting_response') {
    return { ok: true, value: { ...base, stage: 'closed', status: stored.status } };
  }

  const analysis = await analyzeImportRequest(client, stored, now, catalog.value);
  if (!analysis.ok) return analysis;
  const result = analysis.value;
  if (result.stage === 'awaiting_response') {
    return { ok: true, value: { ...base, stage: 'awaiting_response' } };
  }
  if (result.stage === 'invalid') {
    const described = describeIssues(result.issues);
    return {
      ok: true,
      value: {
        ...base,
        stage: 'invalid',
        issues: described.lines,
        hiddenSummary: described.hidden > 0 ? hiddenIssuesSummary(described.hidden) : null,
      },
    };
  }

  const names = catalog.value.examBoardNames;
  const toPreview = (question: HashedQuestion): PreviewQuestion => ({
    index: question.index,
    number: question.number,
    format: question.format,
    baseText: question.baseText,
    statement: question.statement,
    options: question.options,
    answerKey: question.answerKey,
    annulled: question.annulled,
    commentaryMd: question.commentaryMd,
    outdated: question.outdated,
    topics: topicRefs(catalog.value, question.topics),
  });

  let blockedMessage: string | null = null;
  if (result.existingPaper) {
    blockedMessage = `Esta prova já foi importada em ${formatDay(result.existingPaper.createdAt)}.`;
  } else if (result.newQuestions.length === 0) {
    blockedMessage = 'Nada a importar: todas as questões já estão no banco.';
  }

  const skipped: Record<SkipReason, number> = { figure: 0, general_topic: 0, other: 0 };
  for (const item of result.skipped) skipped[item.reason] += 1;

  return {
    ok: true,
    value: {
      ...base,
      stage: 'preview',
      blockedMessage,
      paper: result.paper && {
        ...result.paper,
        examBoardName: boardName(names, result.paper.examBoardId),
      },
      generatedRequest: base.request.generatedRequest,
      counts: {
        newQuestions: result.newQuestions.length,
        skipped,
        alreadyInBank: result.alreadyInBank.length,
        annulled: result.newQuestions.filter((question) => question.annulled).length,
        outdated: result.newQuestions.filter((question) => question.outdated !== null).length,
      },
      alreadyInBank: result.alreadyInBank.map(({ question, existing }) => {
        const where = existing.paper
          ? `prova ${paperLabel(names, existing.paper)}${existing.number === null ? '' : `, questão ${existing.number}`}`
          : 'questão inédita';
        return `${questionLabel(question)}: já no banco (${where}).`;
      }),
      warnings: result.warnings.map(describeWarning),
      sample: result.sample.map(toPreview),
      newQuestions: result.newQuestions.map(toPreview),
    },
  };
}
