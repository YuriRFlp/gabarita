import { Check, CircleAlert } from 'lucide-react';

const CHOICES = [
  { value: 'guess', label: 'Chute' },
  { value: 'doubt', label: 'Dúvida' },
  { value: 'certain', label: 'Certeza' },
] as const;

export type ConfidenceChoice = (typeof CHOICES)[number]['value'];

export type ConfidencePickerProps = {
  id: string;
  name?: string;
  defaultValue?: ConfidenceChoice;
  error?: string;
  required?: boolean;
};

/** Native radio group "Confiança"; the server action reads `name` ("confidence" by default). */
export function ConfidencePicker({
  id,
  name = 'confidence',
  defaultValue,
  error,
  required,
}: ConfidencePickerProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasError = error !== undefined && error !== '';

  return (
    <fieldset
      className={hasError ? 'gb-confidence gb-confidence--invalid' : 'gb-confidence'}
      aria-describedby={hasError ? `${errorId} ${hintId}` : hintId}
    >
      <legend className="gb-confidence__legend">Confiança</legend>
      <div className="gb-segmented">
        {CHOICES.map((choice) => (
          <label key={choice.value} className="gb-segmented__option gb-confidence__option">
            <input
              className="gb-visually-hidden"
              type="radio"
              name={name}
              value={choice.value}
              defaultChecked={defaultValue === choice.value}
              required={required}
            />
            <Check aria-hidden="true" strokeWidth={2} />
            <span>{choice.label}</span>
          </label>
        ))}
      </div>
      <p className="gb-confidence__hint" id={hintId}>
        Chute não conta como acerto firme no domínio.
      </p>
      {hasError && (
        <p className="gb-field__error" id={errorId}>
          <CircleAlert aria-hidden="true" strokeWidth={2} />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  );
}
