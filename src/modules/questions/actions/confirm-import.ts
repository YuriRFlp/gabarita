'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { readAIRequest } from '@/modules/ai';
import { importQuestionBatch, type ImportBatchQuestion } from '../data/import-batch';
import { calendarDayStart } from '../domain';
import {
  IMPORT_FAILED_MESSAGE,
  REQUEST_CLOSED_MESSAGE,
  REQUEST_NOT_FOUND_MESSAGE,
  SAMPLE_REQUIRED_MESSAGE,
  formError,
  type FormState,
} from './form-state';
import { analyzeImportRequest, generatedRequestOf, isImportRequestType } from './import-analysis';
import { importRequestRoute, QUESTIONS_ROUTE } from './routes';
import { formText, requireUser } from './session';

const PAPER_EXISTS_MESSAGE = 'Esta prova já foi importada.';
const NOTHING_TO_IMPORT_MESSAGE = 'Nada a importar: todas as questões já estão no banco.';
const CHANGED_MESSAGE =
  'A resposta guardada não passa mais na validação; valide de novo antes de importar.';

/**
 * "Importar prova" / "Importar inéditas" (CA-18 to CA-21, CA-25, CA-62): revalidates the stored
 * raw_response, requires the checked sample and writes the batch atomically (ADR-015).
 */
export async function confirmImport(_previous: FormState, formData: FormData): Promise<FormState> {
  const requestId = z.uuid().safeParse(formText(formData, 'requestId'));
  if (!requestId.success) return formError(REQUEST_NOT_FOUND_MESSAGE);
  if (formText(formData, 'sampleChecked') !== 'on') {
    return formError(SAMPLE_REQUIRED_MESSAGE, { sampleChecked: SAMPLE_REQUIRED_MESSAGE });
  }

  const { client } = await requireUser();
  const request = await readAIRequest(client, requestId.data);
  if (!request.ok) return formError(IMPORT_FAILED_MESSAGE);
  const stored = request.value;
  if (stored === null || !isImportRequestType(stored.type)) {
    return formError(REQUEST_NOT_FOUND_MESSAGE);
  }
  if (stored.status !== 'awaiting_response') return formError(REQUEST_CLOSED_MESSAGE);
  const type = stored.type;

  const now = new Date();
  const analysis = await analyzeImportRequest(client, { ...stored, type }, now);
  if (!analysis.ok) return formError(IMPORT_FAILED_MESSAGE);
  const result = analysis.value;
  if (result.stage !== 'analyzed') return formError(CHANGED_MESSAGE);
  if (result.existingPaper) return formError(PAPER_EXISTS_MESSAGE);
  if (result.newQuestions.length === 0) return formError(NOTHING_TO_IMPORT_MESSAGE);

  const examBoardId = result.paper?.examBoardId ?? generatedRequestOf(stored)?.examBoardId;
  if (examBoardId === undefined) return formError(IMPORT_FAILED_MESSAGE);
  const questions: ImportBatchQuestion[] = result.newQuestions.map((question) => ({
    ...question,
    examBoardId,
    source: type === 'paper_extraction' ? 'past_paper' : 'ai_manual',
    // A past paper keeps its source while its commentary comes from the AI (question g).
    commentarySource: question.commentaryMd === null ? null : 'ai_manual',
    outdatedAt: question.outdated ? calendarDayStart(question.outdated.markedOn) : null,
  }));

  const imported = await importQuestionBatch(client, {
    aiRequestId: stored.id,
    paper: result.paper,
    questions,
  });
  revalidatePath(importRequestRoute(stored.id));
  if (!imported.ok) {
    return imported.error === 'request_not_open'
      ? formError(REQUEST_CLOSED_MESSAGE)
      : formError(IMPORT_FAILED_MESSAGE);
  }

  revalidatePath(QUESTIONS_ROUTE, 'layout');
  revalidatePath('/topics', 'layout');
  const batch = type === 'paper_extraction' ? 'paper' : 'generated';
  redirect(`${QUESTIONS_ROUTE}?imported=${imported.importedCount}&batch=${batch}`);
}
