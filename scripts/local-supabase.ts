import { execFileSync } from 'node:child_process';
import { z } from 'zod';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The secret key grants full database access, so scripts only accept the local Supabase. */
export function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

const statusSchema = z.object({
  API_URL: z.string(),
  ANON_KEY: z.string().optional(),
  PUBLISHABLE_KEY: z.string().optional(),
  SERVICE_ROLE_KEY: z.string().optional(),
  SECRET_KEY: z.string().optional(),
});

export type LocalSupabase = { url: string; publishableKey: string; secretKey: string };

/** Reads the output of `supabase status -o json`, which may start with lines of plain text. */
export function parseSupabaseStatus(output: string): LocalSupabase {
  const status = statusSchema.parse(JSON.parse(output.slice(output.indexOf('{'))));
  const secretKey = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY;
  if (!secretKey) throw new Error('supabase status did not report the local secret key.');
  const publishableKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  if (!publishableKey) {
    throw new Error('supabase status did not report the local publishable key.');
  }
  return { url: status.API_URL, publishableKey, secretKey };
}

// The secret key is read from `supabase status` on every run and never written to a file.
export function readLocalSupabase(): LocalSupabase {
  return parseSupabaseStatus(
    execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }),
  );
}
