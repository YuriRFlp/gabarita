import { CircleAlert } from 'lucide-react';
import type { TextareaHTMLAttributes } from 'react';
import { CountedTextarea } from './CountedTextarea';

export type TextareaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & {
  id: string;
  label: string;
  error?: string;
  /** Code font, for prompts and pasted JSON. */
  code?: boolean;
  /** Shows the number of characters typed (and the limit, when there is a maxLength). */
  showCount?: boolean;
};

export function TextareaField({
  id,
  label,
  error,
  code,
  showCount,
  className,
  rows = 5,
  'aria-describedby': describedBy,
  ...rest
}: TextareaFieldProps) {
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const hasError = error !== undefined && error !== '';
  const description =
    [describedBy, showCount ? counterId : undefined, hasError ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;
  const classes = [
    'gb-field__input',
    'gb-field__textarea',
    code ? 'gb-field__textarea--code' : undefined,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const textareaProps = {
    ...rest,
    id,
    rows,
    className: classes,
    'aria-invalid': hasError || undefined,
    'aria-describedby': description,
  };

  return (
    <div className="gb-field">
      <label className="gb-field__label" htmlFor={id}>
        {label}
      </label>
      {showCount ? (
        <CountedTextarea {...textareaProps} counterId={counterId} />
      ) : (
        <textarea {...textareaProps} />
      )}
      {hasError && (
        <p className="gb-field__error" id={errorId}>
          <CircleAlert aria-hidden="true" strokeWidth={2} />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
