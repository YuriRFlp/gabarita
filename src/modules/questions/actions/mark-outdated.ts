'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { clearOutdated, markOutdated, readQuestion } from '../data/questions-repository';
import { calendarDate, describeOutdatedMarkIssue, validateOutdatedMark } from '../domain';
import { FIX_FIELDS_MESSAGE, formError, typedValues, type FormState } from './form-state';
import { outdatedMarkFormSchema } from './outdated-mark-schema';
import { paperDetailRoute, QUESTIONS_ROUTE } from './routes';
import { formText, requireUser } from './session';

const NOT_FOUND_MESSAGE = 'Questão não encontrada.';
const SAVE_FAILED_MESSAGE = 'Não foi possível salvar a marca. Tente de novo.';
const FIELDS = ['questionId', 'intent', 'reason', 'replacedBy'];

/**
 * "Marcar como desatualizada" (intent mark) and "Desmarcar" (intent unmark) of the paper detail
 * (CA-68): the mark is dated now; unmarking clears the three columns together.
 */
export async function markQuestionOutdated(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = typedValues(formData, FIELDS);
  const parsed = outdatedMarkFormSchema.safeParse({
    questionId: formText(formData, 'questionId'),
    intent: formText(formData, 'intent'),
    reason: formText(formData, 'reason'),
    replacedBy: formText(formData, 'replacedBy'),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === 'reason')
        fieldErrors.reason = describeOutdatedMarkIssue('reason_length');
      if (issue.path[0] === 'replacedBy') {
        fieldErrors.replacedBy = describeOutdatedMarkIssue('replaced_by_length');
      }
    }
    return Object.keys(fieldErrors).length > 0
      ? formError(FIX_FIELDS_MESSAGE, fieldErrors, values)
      : formError(NOT_FOUND_MESSAGE);
  }

  const now = new Date();
  let mark = null;
  if (parsed.data.intent === 'mark') {
    const validation = validateOutdatedMark(
      {
        reason: parsed.data.reason ?? '',
        replacedBy: parsed.data.replacedBy ?? '',
        markedOn: calendarDate(now),
      },
      now,
    );
    if (!validation.ok) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of validation.issues) {
        if (issue === 'reason_length') fieldErrors.reason = describeOutdatedMarkIssue(issue);
        if (issue === 'replaced_by_length')
          fieldErrors.replacedBy = describeOutdatedMarkIssue(issue);
      }
      return formError(FIX_FIELDS_MESSAGE, fieldErrors, values);
    }
    mark = {
      reason: validation.value.reason,
      replacedBy: validation.value.replacedBy,
      markedAt: now,
    };
  }

  const { client } = await requireUser();
  const question = await readQuestion(client, parsed.data.questionId);
  if (!question.ok) return formError(SAVE_FAILED_MESSAGE, {}, values);
  if (question.value === null || question.value.paperId === null)
    return formError(NOT_FOUND_MESSAGE);

  const written = mark
    ? await markOutdated(client, question.value.id, mark)
    : await clearOutdated(client, question.value.id);
  if (!written.ok) return formError(SAVE_FAILED_MESSAGE, {}, values);
  if (!written.changed) return formError(NOT_FOUND_MESSAGE);

  revalidatePath(QUESTIONS_ROUTE, 'layout');
  revalidatePath('/topics', 'layout');
  const flag = mark ? 'marked' : 'unmarked';
  redirect(`${paperDetailRoute(question.value.paperId)}?${flag}=${question.value.id}`);
}
