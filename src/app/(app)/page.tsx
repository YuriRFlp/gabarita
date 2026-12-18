import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { ExamDateNotice, getExamDateNotice } from '@/modules/settings';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Início' };

export default async function HomePage() {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const notice = await getExamDateNotice(client, data.user.id, new Date());
  return (
    <>
      <h1>Início</h1>
      <ExamDateNotice notice={notice} settingsLink />
      <p>Os módulos de estudo aparecem aqui conforme forem entregues.</p>
    </>
  );
}
