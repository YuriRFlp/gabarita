'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { deleteGenerated, markReviewed, readQuestion } from '../data/questions-repository';
import { decideGeneratedReview, type GeneratedReviewError } from '../domain';
import { formError, type FormState } from './form-state';
import { QUESTIONS_ROUTE, REVIEW_ROUTE } from './routes';
import { formText, requireUser } from './session';

const reviewFormSchema = z.object({
  questionId: z.uuid(),
  intent: z.enum(['approve', 'delete']),
});

const NOT_FOUND_MESSAGE = 'Questão não encontrada.';
const FAILED_MESSAGE = 'Não foi possível concluir a ação. Tente de novo.';
const REFUSED: Record<GeneratedReviewError, string> = {
  not_generated: 'Só questões inéditas geradas por IA passam por esta revisão.',
  already_reviewed: 'Esta questão já foi revisada.',
};

/**
 * "Marcar como revisada" (intent approve) and "Excluir" (intent delete) of /questions/review
 * (CA-27). Success goes back with ?reviewed=1 or ?deleted=1.
 */
export async function reviewGenerated(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = reviewFormSchema.safeParse({
    questionId: formText(formData, 'questionId'),
    intent: formText(formData, 'intent'),
  });
  if (!parsed.success) return formError(NOT_FOUND_MESSAGE);

  const { client } = await requireUser();
  const question = await readQuestion(client, parsed.data.questionId);
  if (!question.ok) return formError(FAILED_MESSAGE);
  if (question.value === null) return formError(NOT_FOUND_MESSAGE);
  const decision = decideGeneratedReview(question.value);
  if (!decision.ok) return formError(REFUSED[decision.error]);

  const written =
    parsed.data.intent === 'approve'
      ? await markReviewed(client, parsed.data.questionId, new Date())
      : await deleteGenerated(client, parsed.data.questionId);
  if (!written.ok) return formError(FAILED_MESSAGE);
  // Changed by someone else between the read and the write.
  if (!written.changed) return formError(REFUSED.already_reviewed);

  revalidatePath(QUESTIONS_ROUTE, 'layout');
  redirect(`${REVIEW_ROUTE}?${parsed.data.intent === 'approve' ? 'reviewed' : 'deleted'}=1`);
}
