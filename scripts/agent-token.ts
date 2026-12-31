import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { runCommand, type CommandRunner } from './command-runner.ts';

const API = 'https://api.github.com';
const REPOSITORY = 'YuriRFlp/gabarita';
const HOST = 'github.com';

/** SPEC-025 § 5.2. GitHub always adds `metadata: read`. */
export const AGENT_PERMISSIONS: Readonly<Record<string, string>> = {
  actions: 'read',
  checks: 'read',
  contents: 'write',
  metadata: 'read',
  pull_requests: 'write',
  statuses: 'read',
};

const installationSchema = z.object({
  id: z.number(),
  repository_selection: z.string(),
  permissions: z.record(z.string(), z.string()),
});
const tokenSchema = z.object({ token: z.string().min(1), expires_at: z.string() });

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

type Credentials = { clientId: string; privateKey: KeyObject };

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** GitHub accepts at most 10 minutes; the start goes back 60 s in case the clocks differ. */
export function createAppJwt({ clientId, privateKey }: Credentials, now: Date): string {
  const seconds = Math.floor(now.getTime() / 1000);
  const claims = { iat: seconds - 60, exp: seconds + 540, iss: clientId };
  const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url(claims)}`;
  return `${unsigned}.${sign('sha256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
}

/** Lists what differs from the spec, so an App with too much power is refused. */
export function permissionProblems(granted: Readonly<Record<string, string>>): string[] {
  const names = new Set([...Object.keys(AGENT_PERMISSIONS), ...Object.keys(granted)]);
  return [...names].sort().flatMap((name) => {
    const expected = AGENT_PERMISSIONS[name] ?? 'nenhuma';
    const actual = granted[name] ?? 'nenhuma';
    return expected === actual ? [] : [`${name}: esperada ${expected}, encontrada ${actual}`];
  });
}

export async function createInstallationToken(
  credentials: Credentials,
  now: Date,
  fetchFn: FetchFn,
): Promise<{ token: string; expiresAt: Date }> {
  const jwt = createAppJwt(credentials, now);

  async function request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
    const response = await fetchFn(`${API}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${jwt}`,
        'x-github-api-version': '2022-11-28',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`O GitHub respondeu ${response.status} a ${method} ${path}`);
    return response.json();
  }

  const installation = installationSchema.parse(
    await request('GET', `/repos/${REPOSITORY}/installation`),
  );
  // The key on this machine can ask for a token of every repository where the App is installed.
  if (installation.repository_selection !== 'selected') {
    throw new Error('O App está em todos os repositórios. Na instalação, deixe só o gabarita.');
  }
  const problems = permissionProblems(installation.permissions);
  if (problems.length > 0) {
    throw new Error(`Permissões do App diferentes da SPEC-025:\n- ${problems.join('\n- ')}`);
  }
  const created = tokenSchema.parse(
    await request('POST', `/app/installations/${installation.id}/access_tokens`, {
      repositories: [REPOSITORY.split('/')[1]],
    }),
  );
  return { token: created.token, expiresAt: new Date(created.expires_at) };
}

/** Hands the token to gh through stdin and makes git use gh for https://github.com. */
export async function loginWithToken(token: string, run: CommandRunner): Promise<void> {
  // Both win over the saved login, so the next gh commands would keep another identity.
  const variable = ['GH_TOKEN', 'GITHUB_TOKEN'].find((name) => process.env[name]);
  if (variable) throw new Error(`Tire ${variable} do ambiente: o gh usaria essa conta.`);

  const steps: readonly (readonly [args: string[], input?: string])[] = [
    [['auth', 'login', '--hostname', HOST, '--git-protocol', 'https', '--with-token'], token],
    [['auth', 'setup-git', '--hostname', HOST]],
  ];
  for (const [args, input] of steps) {
    const result = await run('gh', args, { input });
    if (result.code !== 0) {
      const detail = result.stderr.replaceAll(token, '***').trim();
      throw new Error(`gh ${args.slice(0, 2).join(' ')} falhou: ${detail}`);
    }
  }
}

export async function readCredentials(directory: string): Promise<Credentials> {
  const keyPath = join(directory, 'private-key.pem');
  const { mode } = await stat(keyPath);
  if ((mode & 0o077) !== 0) {
    throw new Error(`Outros usuários podem ler a chave. Rode: chmod 600 ${keyPath}`);
  }
  const clientId = (await readFile(join(directory, 'client-id'), 'utf8')).trim();
  if (clientId === '') throw new Error(`O arquivo client-id está vazio em ${directory}`);
  return { clientId, privateKey: createPrivateKey(await readFile(keyPath)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const credentials = await readCredentials(join(homedir(), '.config', 'gabarita-agent'));
    const { token, expiresAt } = await createInstallationToken(credentials, new Date(), fetch);
    await loginWithToken(token, runCommand);
    console.log(
      `gh e git usam a identidade do agente até ${expiresAt.toLocaleTimeString('pt-BR')}.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
