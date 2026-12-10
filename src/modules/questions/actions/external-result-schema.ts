import { z } from 'zod';
import {
  MAX_EXTERNAL_QUESTION_COUNT,
  MAX_PLATFORM_LENGTH,
  type ExternalResultField,
  type ExternalResultInput,
} from '../domain';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value));

const count = z.coerce.number().int().min(0).max(MAX_EXTERNAL_QUESTION_COUNT);

/** Shape only; coherence (correct ≤ count, dates, topic category) is validateExternalResult's job. */
export const externalResultFormSchema = z.object({
  topicId: z.string().trim().min(1).max(60),
  /** '' = "Não informada". */
  examBoardId: optionalText(30),
  platform: optionalText(MAX_PLATFORM_LENGTH),
  questionCount: z.coerce.number().int().min(1).max(MAX_EXTERNAL_QUESTION_COUNT),
  correctCount: count,
  guessedCorrectCount: z.preprocess((value) => (value === '' || value == null ? 0 : value), count),
  answeredOn: z.iso.date(),
});

export const deleteExternalResultFormSchema = z.object({ id: z.uuid() });

const SHAPE_MESSAGES: Record<ExternalResultField, string> = {
  topicId: 'Escolha um assunto da lista.',
  examBoardId: 'Escolha uma banca da lista.',
  platform: `A plataforma tem no máximo ${MAX_PLATFORM_LENGTH} caracteres.`,
  questionCount: `Informe de 1 a ${MAX_EXTERNAL_QUESTION_COUNT} questões.`,
  correctCount: `Informe os acertos, de 0 a ${MAX_EXTERNAL_QUESTION_COUNT}.`,
  guessedCorrectCount: `Informe os acertos no chute, de 0 a ${MAX_EXTERNAL_QUESTION_COUNT}.`,
  answeredOn: 'Informe a data em que as questões foram resolvidas.',
};

function isField(key: PropertyKey | undefined): key is ExternalResultField {
  return typeof key === 'string' && Object.hasOwn(SHAPE_MESSAGES, key);
}

/** FormData entries → input, or one Portuguese message per field (CA-54, CA-55). */
export function parseExternalResultForm(
  entries: Record<string, FormDataEntryValue | null | undefined>,
):
  | { ok: true; value: ExternalResultInput }
  | { ok: false; fieldErrors: Partial<Record<ExternalResultField, string>> } {
  const parsed = externalResultFormSchema.safeParse({
    topicId: entries.topicId ?? undefined,
    examBoardId: entries.examBoardId ?? '',
    platform: entries.platform ?? '',
    questionCount: entries.questionCount ?? undefined,
    correctCount: entries.correctCount ?? undefined,
    guessedCorrectCount: entries.guessedCorrectCount ?? undefined,
    answeredOn: entries.answeredOn ?? undefined,
  });
  if (parsed.success) return { ok: true, value: parsed.data };

  const fieldErrors: Partial<Record<ExternalResultField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (isField(field)) fieldErrors[field] ??= SHAPE_MESSAGES[field];
  }
  return { ok: false, fieldErrors };
}
