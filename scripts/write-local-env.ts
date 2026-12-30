import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isLocalUrl, readLocalSupabase } from './local-supabase.ts';

export type LocalEnvResult = { ok: true; content: string } | { ok: false; reason: string };

/** Only the two public variables; refuses a URL that is not local. */
export function buildLocalEnv(local: { url: string; publishableKey: string }): LocalEnvResult {
  if (!isLocalUrl(local.url)) {
    return { ok: false, reason: `A URL ${local.url} não é do Supabase local. Nada foi gravado.` };
  }
  return {
    ok: true,
    content: [
      `NEXT_PUBLIC_SUPABASE_URL=${local.url}`,
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${local.publishableKey}`,
      '',
    ].join('\n'),
  };
}

const isFileExistsError = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'EEXIST';

export function writeLocalEnv(deps: {
  file: string;
  readLocal: () => { url: string; publishableKey: string };
  log: (line: string) => void;
}): 'written' | 'refused' {
  let local: { url: string; publishableKey: string };
  try {
    local = deps.readLocal();
  } catch {
    // The error of the CLI may carry the status output, which has the keys.
    deps.log(
      'Não foi possível ler o Supabase local. Se estiver desligado, rode `npm run db:start`; se estiver ligado, confira a saída de `npx supabase status`.',
    );
    return 'refused';
  }

  const env = buildLocalEnv(local);
  if (!env.ok) {
    deps.log(env.reason);
    return 'refused';
  }

  try {
    writeFileSync(deps.file, env.content, { flag: 'wx' });
  } catch (error) {
    if (!isFileExistsError(error)) throw error;
    deps.log(
      'O arquivo .env.local já existe e não foi alterado. Apague-o antes, se quiser recriá-lo.',
    );
    return 'refused';
  }
  deps.log('Arquivo .env.local criado com a URL e a chave publicável do Supabase local.');
  return 'written';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outcome = writeLocalEnv({
    file: fileURLToPath(new URL('../.env.local', import.meta.url)),
    readLocal: readLocalSupabase,
    log: (line) => console.log(line),
  });
  process.exitCode = outcome === 'written' ? 0 : 1;
}
