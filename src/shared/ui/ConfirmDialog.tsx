'use client';

import { useEffect, useId, useRef, type KeyboardEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { useHydrated } from './use-hydrated';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * A modal question with two answers. Cancel holds the first focus: the safe answer is the one a
 * stray Enter picks. Whoever opens it gives the focus back when it closes. It lives in the body,
 * not where it is declared: a modal inside a hidden container (the closed mobile menu) would
 * leave the page inert with nothing visible to answer.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const hydrated = useHydrated();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      cancel.current?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open, hydrated]);

  // Esc would close the dialog behind the caller's back; the caller decides through onCancel.
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onCancel();
  }

  // The page around the dialog must not act on the same Esc, e.g. by closing the menu that holds it.
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') event.stopPropagation();
  }

  if (!hydrated) return null;
  return createPortal(
    <dialog
      ref={dialog}
      className="gb-dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleCancel}
      onKeyDown={handleKeyDown}
    >
      <h2 id={titleId} className="gb-dialog__title">
        {title}
      </h2>
      <p id={descriptionId} className="gb-dialog__description">
        {description}
      </p>
      <div className="gb-dialog__actions">
        <Button ref={cancel} variant="primary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant="secondary" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>,
    document.body,
  );
}
