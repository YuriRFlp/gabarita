'use client';

import { LogOut } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ConfirmDialog, Notice, useShellMenu } from '@/shared/ui';
import { clearOfflineData } from '@/shared/utils/offline-storage';
import { logout } from '../actions/logout';
import { LOGIN_ROUTE } from '../domain';
import { endSession, navigateTo } from './end-session';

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

type Failure = 'offline' | 'failed';

const FAILURE_MESSAGES: Record<Failure, string> = {
  offline:
    'Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho.',
  failed: 'Não foi possível confirmar a saída. Tente de novo; nada foi apagado deste aparelho.',
};

export function LogoutButton({ beforeLeave }: { beforeLeave?: LeaveCheck }) {
  const form = useRef<HTMLFormElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  // The phase is also kept in a ref: a second tap arrives before React renders the first one.
  const phaseRef = useRef<Phase>('idle');
  const refocus = useRef<'button' | 'notice' | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [warning, setWarning] = useState<LeaveWarning | null>(null);
  // Counted so the same failure twice in a row is a new alert, announced again.
  const [failure, setFailure] = useState<{ kind: Failure; attempt: number } | null>(null);
  const attempts = useRef(0);
  const menu = useShellMenu();

  function moveTo(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function fail(kind: Failure) {
    attempts.current += 1;
    setFailure({ kind, attempt: attempts.current });
  }

  useEffect(() => {
    if (phase !== 'idle' || refocus.current === null) return;
    const target =
      refocus.current === 'notice' ? notice.current : form.current?.querySelector('button');
    refocus.current = null;
    target?.focus();
  }, [phase]);

  // The server ends the session before anything is erased: without its answer the device keeps
  // the queue and the snapshot (SPEC-021 § 11.3).
  async function leave() {
    moveTo('leaving');
    const result = await endSession();
    if (result === 'ended') {
      try {
        await clearOfflineData();
      } catch (error) {
        // The session is over either way; another account's data is discarded on open.
        console.error('logout: offline data not cleared', error);
      }
      // A full load also drops the router cache, which holds personal data.
      navigateTo(LOGIN_ROUTE);
      return;
    }
    fail(result);
    refocus.current = 'notice';
    // The mobile menu may have been closed meanwhile: the notice must be seen to take the focus.
    menu.reveal();
    moveTo('idle');
  }

  // Without JavaScript the form posts to the Server Action, and there is no offline data (CA-28).
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phaseRef.current !== 'idle') return;
    setFailure(null);
    if (navigator.onLine === false) {
      fail('offline');
      return;
    }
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
    refocus.current = 'button';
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
          loading={phase === 'checking' || phase === 'leaving'}
        >
          {phase === 'leaving' ? 'Saindo…' : (busyLabel ?? 'Sair')}
        </Button>
        {failure && (
          // Not dismissible: it goes away by itself on the next "Sair".
          <Notice key={failure.attempt} ref={notice} kind="error" tabIndex={-1} dismissible={false}>
            {FAILURE_MESSAGES[failure.kind]}
          </Notice>
        )}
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
