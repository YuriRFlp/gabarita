'use server';

import { redirect } from 'next/navigation';
import { createAIProvider, readAIMode } from '@/modules/ai';
import { readReferenceCatalog } from '../data/reference-catalog';
import {
  buildGeneratedQuestionsPrompt,
  describeGeneratedRequestIssue,
  validateGeneratedRequest,
  type GeneratedRequestIssue,
} from '../domain';
import {
  FIX_FIELDS_MESSAGE,
  START_FAILED_MESSAGE,
  formError,
  startFailure,
  typedValues,
  type FormState,
} from './form-state';
import { GENERATED_REQUEST_FIELDS, parseGeneratedRequestForm } from './generated-request-schema';
import { importRequestRoute } from './routes';
import { requireUser } from './session';

const ISSUE_FIELD: Record<GeneratedRequestIssue, (typeof GENERATED_REQUEST_FIELDS)[number]> = {
  unknown_topic: 'topicId',
  general_topic: 'topicId',
  unknown_subtopic: 'subtopicId',
  unknown_exam_board: 'examBoardId',
  quantity_range: 'quantity',
};

/** "Gerar prompt" of /questions/generate (CA-23): topic × board × format × quantity. */
export async function startGeneratedQuestions(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = typedValues(formData, GENERATED_REQUEST_FIELDS);
  const parsed = parseGeneratedRequestForm(formData);
  if (!parsed.ok) return formError(FIX_FIELDS_MESSAGE, parsed.fieldErrors, values);

  const { client, userId } = await requireUser();
  const [mode, catalog] = await Promise.all([
    readAIMode(client, userId),
    readReferenceCatalog(client),
  ]);
  if (!mode.ok || !catalog.ok) return formError(START_FAILED_MESSAGE, {}, values);

  const request = validateGeneratedRequest(parsed.value, catalog.value);
  if (!request.ok) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of request.issues) {
      fieldErrors[ISSUE_FIELD[issue]] ??= describeGeneratedRequestIssue(issue);
    }
    return formError(FIX_FIELDS_MESSAGE, fieldErrors, values);
  }

  const { topicId, subtopicId, examBoardId, format, quantity } = request.value;
  const started = await createAIProvider(client, mode.value).start({
    type: 'questions',
    prompt: buildGeneratedQuestionsPrompt(catalog.value, request.value),
    reference: {
      topic_id: topicId,
      subtopic_id: subtopicId,
      exam_board_id: examBoardId,
      format,
      quantity,
    },
  });
  if (!started.ok) return startFailure(started, values);
  redirect(importRequestRoute(started.requestId));
}
