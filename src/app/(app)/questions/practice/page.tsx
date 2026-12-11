import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { PRACTICE_ROUTE, PracticeView, answerQuestion, getPractice } from '@/modules/questions';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Prática' };

type PracticePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PracticePage({ searchParams }: PracticePageProps) {
  const params = await searchParams;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getPractice(client, data.user.id, params, new Date());
  return <PracticeView result={result} answerAction={answerQuestion} retryHref={PRACTICE_ROUTE} />;
}
