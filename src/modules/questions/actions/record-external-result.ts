'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getPriorityInputs } from '@/modules/topics';
import { insertExternalResult } from '../data/external-results-repository';
import { readExamBoards } from '../data/reference-catalog';
import { describeExternalResultIssues, validateExternalResult } from '../domain';
import { parseExternalResultForm } from './external-result-schema';
import { FIX_FIELDS_MESSAGE, formError, typedValues, type FormState } from './form-state';
import { EXTERNAL_RESULTS_ROUTE } from './routes';
import { requireUser } from './session';

const SAVE_FAILED_MESSAGE = 'Não foi possível registrar o resultado. Tente de novo.';
const FIELDS = [
  'topicId',
  'examBoardId',
  'platform',
  'questionCount',
  'correctCount',
  'guessedCorrectCount',
  'answeredOn',
];

/** "Registrar resultado" (CA-54, CA-55): back to /questions/external?recorded=<id>. */
export async function recordExternalResult(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = typedValues(formData, FIELDS);
  const parsed = parseExternalResultForm(Object.fromEntries(formData));
  if (!parsed.ok) return formError(FIX_FIELDS_MESSAGE, parsed.fieldErrors, values);

  const { client, userId } = await requireUser();
  const [inputs, boards] = await Promise.all([
    getPriorityInputs(client, userId),
    readExamBoards(client),
  ]);
  if (!inputs.ok || !boards.ok) return formError(SAVE_FAILED_MESSAGE, {}, values);

  const validation = validateExternalResult(
    parsed.value,
    { topics: inputs.value.topics, examBoardIds: boards.value.map((board) => board.id) },
    new Date(),
  );
  if (!validation.ok) {
    return formError(FIX_FIELDS_MESSAGE, describeExternalResultIssues(validation.issues), values);
  }

  const inserted = await insertExternalResult(client, userId, validation.value);
  if (!inserted.ok) return formError(SAVE_FAILED_MESSAGE, {}, values);

  revalidatePath(EXTERNAL_RESULTS_ROUTE);
  revalidatePath('/questions');
  revalidatePath('/topics', 'layout');
  redirect(`${EXTERNAL_RESULTS_ROUTE}?recorded=${inserted.id}`);
}
