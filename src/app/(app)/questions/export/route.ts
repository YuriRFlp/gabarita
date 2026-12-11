import { redirect } from 'next/navigation';
import { LOGIN_ROUTE } from '@/modules/auth';
import { getExport } from '@/modules/questions';
import { createSupabaseServerClient } from '@/shared/supabase';

/** GET /questions/export (CA-43): the whole bank as a JSON attachment; personal data stays out. */
export async function GET(): Promise<Response> {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const result = await getExport(client, new Date());
  if (!result.ok)
    return Response.json({ error: 'Não foi possível exportar o banco.' }, { status: 500 });
  return new Response(JSON.stringify(result.value.body, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${result.value.fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
