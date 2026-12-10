import { z } from 'zod';
import {
  DEFAULT_GENERATED_QUANTITY,
  MAX_GENERATED_QUANTITY,
  MIN_GENERATED_QUANTITY,
  QUESTION_FORMATS,
} from '../domain';

/** "Gerar inéditas" form (CA-23): '' subtopic = "Qualquer"; empty quantity = 5 (rule r). */
export const generatedRequestFormSchema = z.object({
  topicId: z.string().trim().min(1).max(60),
  subtopicId: z.union([z.literal('').transform(() => null), z.uuid()]),
  examBoardId: z.string().trim().min(1).max(30),
  format: z.enum(QUESTION_FORMATS),
  quantity: z.preprocess(
    (value) => (value === '' || value == null ? DEFAULT_GENERATED_QUANTITY : value),
    z.coerce.number().int().min(MIN_GENERATED_QUANTITY).max(MAX_GENERATED_QUANTITY),
  ),
});

export const GENERATED_REQUEST_FIELDS = [
  'topicId',
  'subtopicId',
  'examBoardId',
  'format',
  'quantity',
] as const;
type GeneratedRequestField = (typeof GENERATED_REQUEST_FIELDS)[number];

const SHAPE_MESSAGES: Record<GeneratedRequestField, string> = {
  topicId: 'Escolha um assunto da lista.',
  subtopicId: 'Escolha um subtópico da lista, ou "Qualquer".',
  examBoardId: 'Escolha uma banca da lista.',
  format: 'Escolha o formato: múltipla escolha ou Certo/Errado.',
  quantity: `Peça de ${MIN_GENERATED_QUANTITY} a ${MAX_GENERATED_QUANTITY} questões.`,
};

function isField(key: PropertyKey | undefined): key is GeneratedRequestField {
  return typeof key === 'string' && Object.hasOwn(SHAPE_MESSAGES, key);
}

export function parseGeneratedRequestForm(formData: FormData) {
  const parsed = generatedRequestFormSchema.safeParse({
    topicId: formData.get('topicId') ?? undefined,
    subtopicId: formData.get('subtopicId') ?? '',
    examBoardId: formData.get('examBoardId') ?? undefined,
    format: formData.get('format') ?? undefined,
    quantity: formData.get('quantity') ?? '',
  });
  if (parsed.success) return { ok: true as const, value: parsed.data };
  const fieldErrors: Partial<Record<GeneratedRequestField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (isField(field)) fieldErrors[field] ??= SHAPE_MESSAGES[field];
  }
  return { ok: false as const, fieldErrors };
}
