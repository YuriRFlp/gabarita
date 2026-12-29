import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { CatalogView, getCatalog, parseCatalogQuery } from '@/modules/catalog';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Catálogo' };

type CatalogPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const filters = parseCatalogQuery(await searchParams);
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  return <CatalogView result={await getCatalog(client, filters)} filters={filters} />;
}
