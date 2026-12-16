'use client';

import { LogOut } from 'lucide-react';
import { useRef, type FormEvent } from 'react';
import { Button } from '@/shared/ui';
import { clearOfflineData } from '@/shared/utils/offline-storage';
import { logout } from '../actions/logout';

export function LogoutButton() {
  const cleared = useRef(false);

  // The device's offline data goes first, then the form is sent again (SPEC-021 CA-16). Without
  // JavaScript the form posts directly, and there is no offline data either.
  async function clearThenSubmit(event: FormEvent<HTMLFormElement>) {
    if (cleared.current) return;
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await clearOfflineData();
    } catch (error) {
      // Signing out matters more than the cleanup: another account's data is discarded on open.
      console.error('logout: offline data not cleared', error);
    }
    cleared.current = true;
    form.requestSubmit();
  }

  return (
    <form action={logout} onSubmit={clearThenSubmit}>
      <Button type="submit" variant="text" icon={<LogOut aria-hidden />}>
        Sair
      </Button>
    </form>
  );
}
