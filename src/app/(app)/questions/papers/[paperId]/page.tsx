import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { PaperDetailView, getPaperDetail, paperDetailRoute } from '@/modules/questions';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Prova' };

type PaperPageProps = { params: Promise<{ paperId: string }> };

export default async function PaperPage({ params }: PaperPageProps) {
  const { paperId } = await params;
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getPaperDetail(client, paperId);
  if (!result.ok) {
    return <PaperDetailView result={{ ok: false }} retryHref={paperDetailRoute(paperId)} />;
  }
  if (result.value === null) notFound();
  return (
    <PaperDetailView
      result={{ ok: true, value: result.value }}
      retryHref={paperDetailRoute(paperId)}
    />
  );
}
