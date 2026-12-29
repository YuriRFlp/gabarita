import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { LOGIN_ROUTE } from '@/modules/auth';
import { CourtDetailView, courtIdSchema, getCourtDetail } from '@/modules/catalog';
import { createSupabaseServerClient } from '@/shared/supabase';

type CourtPageProps = { params: Promise<{ courtId: string }> };

// Shared between generateMetadata and the page so the data is read once per request.
const loadDetail = cache(async (courtId: string) => {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);
  return getCourtDetail(client, courtId);
});

export async function generateMetadata({ params }: CourtPageProps): Promise<Metadata> {
  const { courtId } = await params;
  if (!courtIdSchema.safeParse(courtId).success) return { title: 'Catálogo' };
  const result = await loadDetail(courtId);
  return { title: result.ok && result.value ? result.value.court.acronym : 'Catálogo' };
}

export default async function CourtPage({ params }: CourtPageProps) {
  const { courtId } = await params;
  if (!courtIdSchema.safeParse(courtId).success) notFound();

  const result = await loadDetail(courtId);
  const retryHref = `/catalog/${courtId}`;
  if (!result.ok) return <CourtDetailView result={result} retryHref={retryHref} />;
  if (result.value === null) notFound();
  return <CourtDetailView result={{ ok: true, value: result.value }} retryHref={retryHref} />;
}
