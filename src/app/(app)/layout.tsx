import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from '@/app/logo';
import { createSupabaseServerClient } from '@/shared/supabase';
import { LOGIN_ROUTE } from '@/modules/auth';
import { AppShell } from './app-shell';
import { LogoutControl } from './logout-control';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  return (
    <AppShell logo={<Logo />} actions={<LogoutControl />}>
      {children}
    </AppShell>
  );
}
