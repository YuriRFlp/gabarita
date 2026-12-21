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

/** A FormData field as a string; absent or a file becomes undefined. */
export function formText(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === 'string' ? value : undefined;
}

/** Every string value of a repeated field (checkboxes), in form order. */
export function formTexts(formData: FormData, name: string): string[] {
  return formData.getAll(name).filter((value): value is string => typeof value === 'string');
}
