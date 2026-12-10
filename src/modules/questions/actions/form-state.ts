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
