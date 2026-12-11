import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { QuestionBankView, getQuestionBank } from '@/modules/questions';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Banco de questões' };

type QuestionsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function QuestionsPage({ searchParams }: QuestionsPageProps) {
  const params = await searchParams;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getQuestionBank(client, data.user.id, params, new Date());
  return <QuestionBankView result={result} />;
}
