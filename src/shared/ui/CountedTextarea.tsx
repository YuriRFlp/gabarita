'use client';

import { useEffect, useRef, useState, type TextareaHTMLAttributes } from 'react';

type CountedTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { counterId: string };

/** Textarea with a character counter; used by TextareaField, not on its own. */
export function CountedTextarea({ counterId, onChange, ...rest }: CountedTextareaProps) {
  const { value, defaultValue, maxLength } = rest;
  const ref = useRef<HTMLTextAreaElement>(null);
  const initialLength = String(defaultValue ?? '').length;
  const [typedLength, setTypedLength] = useState(initialLength);
  const length = value === undefined ? typedLength : String(value).length;

  // A form reset (React does it after a successful action) fires no change event on the field.
  useEffect(() => {
    const form = ref.current?.form;
    const handleReset = () => setTypedLength(initialLength);
    form?.addEventListener('reset', handleReset);
    return () => form?.removeEventListener('reset', handleReset);
  }, [initialLength]);

  return (
    <>
      <textarea
        {...rest}
        ref={ref}
        onChange={(event) => {
          setTypedLength(event.target.value.length);
          onChange?.(event);
        }}
      />
      <p className="gb-field__counter" id={counterId}>
        {maxLength === undefined ? `${length} caracteres` : `${length} de ${maxLength} caracteres`}
      </p>
    </>
  );
}
