'use client';

import { Check, CircleAlert, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from './Button';
import { useHydrated } from './use-hydrated';

export type CopyButtonProps = {
  text: string;
  label?: string;
  copiedMessage?: string;
};

/**
 * Copies `text` to the clipboard. Renders nothing without JavaScript, so the caller must also show
 * the text in a selectable field (e.g. a read-only TextareaField).
 */
export function CopyButton({ text, label = 'Copiar', copiedMessage = 'Copiado' }: CopyButtonProps) {
  const hydrated = useHydrated();
  const [outcome, setOutcome] = useState<'idle' | 'copied' | 'failed'>('idle');

  if (!hydrated) return null;

  async function copy() {
    // Emptying the live region first makes a second copy be announced again.
    setOutcome('idle');
    try {
      await navigator.clipboard.writeText(text);
      setOutcome('copied');
    } catch {
      // Also covers an insecure context, where navigator.clipboard does not exist.
      setOutcome('failed');
    }
  }

  return (
    <div className="gb-copy-button">
      <Button variant="secondary" icon={<Copy aria-hidden="true" strokeWidth={2} />} onClick={copy}>
        {label}
      </Button>
      <span role="status">
        {outcome === 'copied' ? (
          <span className="gb-copy-button__status gb-copy-button__status--copied">
            <Check aria-hidden="true" strokeWidth={2} />
            {copiedMessage}
          </span>
        ) : null}
        {outcome === 'failed' ? (
          <span className="gb-copy-button__status gb-copy-button__status--failed">
            <CircleAlert aria-hidden="true" strokeWidth={2} />
            Não foi possível copiar. Selecione o texto e copie.
          </span>
        ) : null}
      </span>
    </div>
  );
}
