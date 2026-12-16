import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { OfflineSync, ReviewView, getReview, rateCard } from '@/modules/review';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Revisão' };

type ReviewPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ReviewPage({ searchParams }: ReviewPageProps) {
  const params = await searchParams;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getReview(client, data.user.id, params, new Date());
  return (
    <>
      <OfflineSync userId={data.user.id} />
      <ReviewView result={result} rateAction={rateCard} />
    </>
  );
}
