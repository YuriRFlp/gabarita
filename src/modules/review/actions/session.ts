import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { createSupabaseServerClient, type DbClient } from '@/shared/supabase';

/** For Server Actions: the request's client and user, or a redirect to the login. */
export async function requireUser(): Promise<{ client: DbClient; userId: string }> {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);
  return { client, userId: data.user.id };
}
