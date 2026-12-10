'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { deleteExternalResult as removeExternalResult } from '../data/external-results-repository';
import { deleteExternalResultFormSchema } from './external-result-schema';
import { formError, type FormState } from './form-state';
import { EXTERNAL_RESULTS_ROUTE } from './routes';
import { formText, requireUser } from './session';

const NOT_FOUND_MESSAGE = 'Lançamento não encontrado';
const DELETE_FAILED_MESSAGE = 'Não foi possível excluir o lançamento. Tente de novo.';

/** "Excluir" after the in-page confirmation (CA-60); another user's id is "not found". */
export async function deleteExternalResult(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = deleteExternalResultFormSchema.safeParse({ id: formText(formData, 'id') });
  if (!parsed.success) return formError(NOT_FOUND_MESSAGE);

  const { client, userId } = await requireUser();
  const deleted = await removeExternalResult(client, userId, parsed.data.id);
  if (!deleted.ok) return formError(DELETE_FAILED_MESSAGE);
  if (!deleted.deleted) return formError(NOT_FOUND_MESSAGE);

  revalidatePath(EXTERNAL_RESULTS_ROUTE);
  revalidatePath('/questions');
  revalidatePath('/topics', 'layout');
  redirect(`${EXTERNAL_RESULTS_ROUTE}?deleted=1`);
}
