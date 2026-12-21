import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import {
  TutoringSelectionView,
  getTutoringSelection,
  startErrorTutoring,
} from '@/modules/error-tutor';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Tutor de erros' };

type TutorPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TutorPage({ searchParams }: TutorPageProps) {
  const params = await searchParams;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getTutoringSelection(client, data.user.id, params, new Date());
  return <TutoringSelectionView result={result} startAction={startErrorTutoring} />;
}
