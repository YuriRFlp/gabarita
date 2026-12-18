import { z } from 'zod';
import { MAX_EXAM_DATE_YEARS_AHEAD, type ExamDateError } from '../domain';

// Same pattern as the exam weights form; settings may not import the topics module.
const EXAM_ID_PATTERN = /^[a-z0-9_]{1,64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const studyTargetSchema = z.object({
  targetExamId: z.union([z.literal('').transform(() => null), z.string().regex(EXAM_ID_PATTERN)]),
  targetNoticePublished: z
    .literal('on')
    .optional()
    .transform((value) => value === 'on'),
  targetExamDate: z.union([z.literal('').transform(() => null), z.string().regex(ISO_DATE)]),
});

export type StudyTargetFormState =
  | { status: 'idle' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string; fieldErrors?: { targetExamDate?: string } };

export const INITIAL_STUDY_TARGET_STATE: StudyTargetFormState = { status: 'idle' };

export const STUDY_TARGET_SAVED_MESSAGE = 'Concurso-alvo salvo.';
export const EXAM_DATE_CLEARED_MESSAGE =
  'Concurso-alvo salvo. A data da prova foi apagada porque o concurso-alvo mudou.';
export const NOTICE_REQUIRES_TARGET_MESSAGE =
  'Escolha o concurso-alvo antes de marcar o edital como publicado.';
export const STUDY_TARGET_FAILURE_MESSAGE =
  'Não foi possível salvar o concurso-alvo. Tente de novo.';
export const EXAM_DATE_FIX_MESSAGE = 'Corrija a data da prova.';

export const EXAM_DATE_ERROR_MESSAGES: Readonly<Record<ExamDateError, string>> = {
  past_date: 'A data da prova já passou.',
  too_far: `A data da prova pode estar no máximo ${MAX_EXAM_DATE_YEARS_AHEAD} anos à frente.`,
  requires_target: 'Escolha o concurso-alvo antes da data.',
  invalid_date: 'Informe uma data válida.',
};

export function examDateError(error: ExamDateError): StudyTargetFormState {
  return {
    status: 'error',
    message: EXAM_DATE_FIX_MESSAGE,
    fieldErrors: { targetExamDate: EXAM_DATE_ERROR_MESSAGES[error] },
  };
}

/**
 * Unchecked boxes and disabled fields are absent from the FormData: `undefined` for the box and
 * an empty date (no date) for the date field, which the form disables without a target exam.
 */
export function readStudyTargetForm(formData: FormData) {
  return studyTargetSchema.safeParse({
    targetExamId: formData.get('targetExamId'),
    targetNoticePublished: formData.get('targetNoticePublished') ?? undefined,
    targetExamDate: formData.get('targetExamDate') ?? '',
  });
}
