'use client';

import { LogOut } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ConfirmDialog, useShellMenu } from '@/shared/ui';
import { clearOfflineData } from '@/shared/utils/offline-storage';
import { logout } from '../actions/logout';

/** What the user must accept before leaving. */
export type LeaveWarning = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
};

/**
 * Runs before the session ends. Resolves to null when nothing would be lost. `busy` changes the
 * button label while the check does slow work.
 */
export type LeaveCheck = (report: {
  busy: (label: string) => void;
}) => Promise<LeaveWarning | null>;

type Phase = 'idle' | 'checking' | 'confirming' | 'leaving';

export function LogoutButton({ beforeLeave }: { beforeLeave?: LeaveCheck }) {
  const form = useRef<HTMLFormElement>(null);
  // The phase is also kept in a ref: a second tap arrives before React renders the first one.
  const phaseRef = useRef<Phase>('idle');
  const released = useRef(false);
  const refocus = useRef(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [warning, setWarning] = useState<LeaveWarning | null>(null);
  const menu = useShellMenu();

  function moveTo(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  useEffect(() => {
    if (phase !== 'idle' || !refocus.current) return;
    refocus.current = false;
    form.current?.querySelector('button')?.focus();
  }, [phase]);

  // The device's offline data goes first, then the form is sent again (SPEC-021 CA-16).
  async function leave() {
    moveTo('leaving');
    try {
      await clearOfflineData();
    } catch (error) {
      // Signing out matters more than the cleanup: another account's data is discarded on open.
      console.error('logout: offline data not cleared', error);
    }
    released.current = true;
    form.current?.requestSubmit();
  }

  // Without JavaScript the form posts directly, and there is no offline data either (CA-28).
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (released.current) {
      released.current = false;
      return;
    }
    event.preventDefault();
    if (phaseRef.current !== 'idle') return;
    if (!beforeLeave) {
      await leave();
      return;
    }

    moveTo('checking');
    let found: LeaveWarning | null = null;
    try {
      found = await beforeLeave({ busy: setBusyLabel });
    } catch (error) {
      // A check that fails cannot keep anyone signed in (SPEC-021 § 10.3, item 7).
      console.error('logout: the check before leaving failed', error);
    }
    setBusyLabel(null);
    if (found === null) {
      await leave();
      return;
    }
    setWarning(found);
    moveTo('confirming');
  }

  function cancel() {
    if (phaseRef.current !== 'confirming') return;
    refocus.current = true;
    // The mobile menu may have been closed while sending: "Sair" must be seen to take the focus.
    menu.reveal();
    moveTo('idle');
  }

  function confirm() {
    if (phaseRef.current !== 'confirming') return;
    void leave();
  }

  return (
    <>
      <form ref={form} action={logout} onSubmit={handleSubmit}>
        <Button
          type="submit"
          variant="text"
          icon={<LogOut aria-hidden />}
          disabled={phase !== 'idle'}
          loading={phase === 'checking'}
        >
          {busyLabel ?? 'Sair'}
        </Button>
      </form>
      {warning && (
        <ConfirmDialog
          open={phase === 'confirming'}
          title={warning.title}
          description={warning.description}
          confirmLabel={warning.confirmLabel}
          cancelLabel={warning.cancelLabel}
          onConfirm={confirm}
          onCancel={cancel}
        />
      )}
    </>
  );
}
