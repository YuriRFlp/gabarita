import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import {
  TutoringRequestView,
  confirmErrorTutoring,
  discardErrorTutoring,
  getTutoring,
  submitErrorTutoring,
} from '@/modules/error-tutor';
import { createSupabaseServerClient } from '@/shared/supabase';

export const metadata: Metadata = { title: 'Tutoria' };

type TutoringPageProps = {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TutoringPage({ params, searchParams }: TutoringPageProps) {
  const [{ requestId }, query] = await Promise.all([params, searchParams]);
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getTutoring(client, data.user.id, requestId, new Date());
  let view: Parameters<typeof TutoringRequestView>[0]['result'] = { ok: false };
  if (result.ok) {
    if (result.value === null) notFound();
    view = { ok: true, value: result.value };
  }
  return (
    <TutoringRequestView
      result={view}
      submitAction={submitErrorTutoring}
      confirmAction={confirmErrorTutoring}
      discardAction={discardErrorTutoring}
      confirmDiscard={query.confirm === 'discard'}
    />
  );
}
