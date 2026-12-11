import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import {
  EXTERNAL_RESULTS_ROUTE,
  ExternalResultsView,
  deleteExternalResult,
  getExternalResults,
  recordExternalResult,
} from '@/modules/questions';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Resultados externos' };

type ExternalResultsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ExternalResultsPage({ searchParams }: ExternalResultsPageProps) {
  const params = await searchParams;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getExternalResults(client, data.user.id, params, new Date());
  return (
    <ExternalResultsView
      result={result}
      recordAction={recordExternalResult}
      deleteAction={deleteExternalResult}
      retryHref={EXTERNAL_RESULTS_ROUTE}
    />
  );
}
