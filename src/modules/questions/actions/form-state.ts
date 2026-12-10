import type { AIRequestStarted } from '@/modules/ai';

/** State of the module's forms under useActionState; a success redirects instead of returning. */
export type FormState =
  | { status: 'idle' }
  | {
      status: 'error';
      message: string;
      /** One Portuguese message per field name. */
      fieldErrors: Readonly<Record<string, string>>;
      /** What the user typed, to refill the form after a plain (no JavaScript) post. */
      values: Readonly<Record<string, string>>;
    };

export const INITIAL_FORM_STATE: FormState = { status: 'idle' };

export const FIX_FIELDS_MESSAGE = 'Corrija os campos destacados.';
export const REQUEST_NOT_FOUND_MESSAGE = 'Solicitação não encontrada.';
export const REQUEST_CLOSED_MESSAGE = 'Esta solicitação já foi concluída.';
export const AI_OFF_MESSAGE =
  'A IA está desligada: importar provas e gerar inéditas fica indisponível.';
export const AI_API_MESSAGE = 'O modo de IA por API ainda não está disponível.';
export const START_FAILED_MESSAGE = 'Não foi possível criar a solicitação. Tente de novo.';
export const IMPORT_FAILED_MESSAGE = 'A importação não foi concluída; nada foi gravado.';
export const SAMPLE_REQUIRED_MESSAGE = 'Marque "Conferi a amostra com o PDF" para importar.';

export function formError(
  message: string,
  fieldErrors: Readonly<Record<string, string>> = {},
  values: Readonly<Record<string, string>> = {},
): FormState {
  return { status: 'error', message, fieldErrors, values };
}

/** Every string entry of the form, to send back as `values`. */
export function typedValues(
  formData: FormData,
  names: ReadonlyArray<string>,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const name of names) {
    const value = formData.get(name);
    if (typeof value === 'string') values[name] = value;
  }
  return values;
}

export function startFailure(
  started: Extract<AIRequestStarted, { ok: false }>,
  values: Readonly<Record<string, string>> = {},
): FormState {
  if (started.error === 'ai_off') return formError(AI_OFF_MESSAGE, {}, values);
  if (started.error === 'api_not_available') return formError(AI_API_MESSAGE, {}, values);
  return formError(START_FAILED_MESSAGE, {}, values);
}
