'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { readAIRequest, saveManualResponse } from '@/modules/ai';
import { describeIssue } from '../domain';
import {
  FIX_FIELDS_MESSAGE,
  REQUEST_CLOSED_MESSAGE,
  REQUEST_NOT_FOUND_MESSAGE,
  formError,
  typedValues,
  type FormState,
} from './form-state';
import { isImportRequestType } from './import-analysis';
import {
  MAX_PAPER_QUESTIONS,
  MAX_RAW_RESPONSE_BYTES,
  pastedResponseFormSchema,
} from './import-payload-schema';
import { importRequestRoute } from './routes';
import { formText, requireUser } from './session';

const SAVE_FAILED_MESSAGE = 'Não foi possível guardar a resposta. Tente de novo.';
const EXPECTED_COUNT_MESSAGE = `Informe quantas questões a prova tem, de 1 a ${MAX_PAPER_QUESTIONS}.`;
const FIELDS = ['requestId', 'rawResponse', 'expectedCount'] as const;

/**
 * "Validar": stores the pasted response (even when it is not valid JSON, CA-1) and the expected
 * count, then reopens the request page, whose reader validates from what was stored (CA-21).
 */
export async function submitAIResponse(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = typedValues(formData, FIELDS);
  const expectedCountText = formText(formData, 'expectedCount')?.trim();
  const parsed = pastedResponseFormSchema.safeParse({
    requestId: formText(formData, 'requestId'),
    rawResponse: formText(formData, 'rawResponse') ?? '',
    expectedCount: expectedCountText === '' ? undefined : expectedCountText,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === 'rawResponse') {
        fieldErrors.rawResponse ??=
          (values.rawResponse ?? '') === ''
            ? 'Cole a resposta do Claude.'
            : describeIssue({ kind: 'response_too_large', maxBytes: MAX_RAW_RESPONSE_BYTES });
      } else if (field === 'expectedCount') {
        fieldErrors.expectedCount ??= EXPECTED_COUNT_MESSAGE;
      }
    }
    if (Object.keys(fieldErrors).length === 0) return formError(REQUEST_NOT_FOUND_MESSAGE);
    // A 1 MB paste is not sent back: the browser still has it, and the page would double in size.
    return formError(FIX_FIELDS_MESSAGE, fieldErrors, {
      ...values,
      rawResponse: fieldErrors.rawResponse ? '' : (values.rawResponse ?? ''),
    });
  }

  const { client } = await requireUser();
  const request = await readAIRequest(client, parsed.data.requestId);
  if (!request.ok) return formError(SAVE_FAILED_MESSAGE, {}, values);
  if (request.value === null || !isImportRequestType(request.value.type)) {
    return formError(REQUEST_NOT_FOUND_MESSAGE);
  }
  if (request.value.status !== 'awaiting_response') return formError(REQUEST_CLOSED_MESSAGE);

  const isPaper = request.value.type === 'paper_extraction';
  if (isPaper && parsed.data.expectedCount === undefined) {
    return formError(FIX_FIELDS_MESSAGE, { expectedCount: EXPECTED_COUNT_MESSAGE }, values);
  }

  const saved = await saveManualResponse(
    client,
    parsed.data.requestId,
    parsed.data.rawResponse,
    isPaper ? { expected_count: parsed.data.expectedCount ?? null } : {},
  );
  if (!saved.ok) {
    return saved.error === 'not_open'
      ? formError(REQUEST_CLOSED_MESSAGE)
      : formError(SAVE_FAILED_MESSAGE, {}, values);
  }

  revalidatePath(importRequestRoute(parsed.data.requestId));
  redirect(importRequestRoute(parsed.data.requestId));
}
