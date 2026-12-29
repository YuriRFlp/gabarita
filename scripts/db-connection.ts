// Direct connection to the local or linked database as its owner, shared by the administration scripts (ADR-026).
import type pg from 'pg';
import { requireDbPassword } from './remote-env.ts';

/** Supabase's public root certificate, downloaded once from the dashboard (see the runbook). */
export const CA_PATH = 'supabase/prod-ca-2021.crt';

export type ConnectionDeps = {
  env: Record<string, string | undefined>;
  linkedRef: () => Promise<string | null>;
  poolerUrl: () => Promise<string | null>;
  rootCertificate: () => Promise<string | null>;
  log: (line: string) => void;
};

export type TargetOptions =
  | { kind: 'local'; readOnly: boolean }
  | { kind: 'remote'; poolerUrl: string; password: string; ca: string; readOnly: boolean };

// The published default of every local Supabase stack, not a secret.
const LOCAL_CONNECTION = {
  host: '127.0.0.1',
  port: 54322,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
};

export function connectionConfig(options: TargetOptions): pg.ClientConfig {
  if (options.kind === 'local') return { ...LOCAL_CONNECTION };
  const url = new URL(options.poolerUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: options.password,
    database: url.pathname.slice(1) || 'postgres',
    // The server certificate is verified against Supabase's own root, never skipped.
    ssl: { ca: options.ca, rejectUnauthorized: true },
  };
}

/** Reports what is missing and returns null when the remote cannot be reached safely. */
export async function connectionOptions(
  target: { remote: boolean; readOnly: boolean },
  deps: ConnectionDeps,
): Promise<{ options: TargetOptions; ref: string | null } | null> {
  if (!target.remote) return { options: { kind: 'local', readOnly: target.readOnly }, ref: null };
  const password = requireDbPassword(deps.env);
  if (!password.ok) {
    deps.log(password.message);
    return null;
  }
  const ref = await deps.linkedRef();
  const poolerUrl = await deps.poolerUrl();
  if (ref === null || poolerUrl === null) {
    deps.log(
      'Nenhum projeto Supabase está ligado. Rode `npm run db:link -- <identificador>` primeiro.',
    );
    return null;
  }
  const ca = await deps.rootCertificate();
  if (ca === null) {
    deps.log(
      `Falta o certificado do Supabase em ${CA_PATH}. Baixe em Database Settings, SSL Configuration (ver o runbook de carga).`,
    );
    return null;
  }
  const options: TargetOptions = {
    kind: 'remote',
    poolerUrl,
    password: deps.env.SUPABASE_DB_PASSWORD ?? '',
    ca,
    readOnly: target.readOnly,
  };
  return { options, ref };
}
