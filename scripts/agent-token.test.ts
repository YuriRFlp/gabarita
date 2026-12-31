import { generateKeyPairSync, verify } from 'node:crypto';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGENT_PERMISSIONS,
  createAppJwt,
  createInstallationToken,
  loginWithToken,
  permissionProblems,
  readCredentials,
} from './agent-token.ts';
import type { CommandRunner } from './command-runner.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const credentials = { clientId: 'Iv23_TESTE', privateKey };
const NOW = new Date('2027-01-05T12:00:00Z');
const TOKEN = 'ghs_TOKEN_DE_TESTE';

const decode = (part: string): unknown => JSON.parse(Buffer.from(part, 'base64url').toString());

describe('SPEC-025 § 5.2 — createAppJwt', () => {
  it('signs with RS256 a claim that GitHub accepts', () => {
    const [header, claims, signature] = createAppJwt(credentials, NOW).split('.') as [
      string,
      string,
      string,
    ];

    expect(decode(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
    const seconds = NOW.getTime() / 1000;
    expect(decode(claims)).toEqual({ iat: seconds - 60, exp: seconds + 540, iss: 'Iv23_TESTE' });
    const signed = Buffer.from(`${header}.${claims}`);
    expect(verify('sha256', signed, publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  });
});

describe('SPEC-025 § 5.2 — permissionProblems', () => {
  it('accepts exactly the permissions of the spec', () => {
    expect(permissionProblems(AGENT_PERMISSIONS)).toEqual([]);
  });

  it.each(['administration', 'workflows', 'environments', 'secrets', 'actions_variables'])(
    'refuses an App that can write %s',
    (name) => {
      expect(permissionProblems({ ...AGENT_PERMISSIONS, [name]: 'write' })).toEqual([
        `${name}: esperada nenhuma, encontrada write`,
      ]);
    },
  );

  it('refuses the writing of statuses and a missing permission', () => {
    const granted: Record<string, string> = { ...AGENT_PERMISSIONS, statuses: 'write' };
    delete granted.contents;
    expect(permissionProblems(granted)).toEqual([
      'contents: esperada write, encontrada nenhuma',
      'statuses: esperada read, encontrada write',
    ]);
  });
});

describe('SPEC-025 § 5.2 — createInstallationToken', () => {
  function fakeGitHub(
    permissions: Readonly<Record<string, string>>,
    { status = 200, repository_selection = 'selected' } = {},
  ) {
    const calls: { method?: string; url: string; body?: unknown }[] = [];
    const fetchFn = async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method, url, body: init?.body });
      return url.endsWith('/installation')
        ? Response.json({ id: 9, repository_selection, permissions }, { status })
        : Response.json({ token: TOKEN, expires_at: '2027-01-05T13:00:00Z' }, { status: 201 });
    };
    return { calls, fetchFn };
  }

  it('asks for a token of this repository only', async () => {
    const { calls, fetchFn } = fakeGitHub(AGENT_PERMISSIONS);

    expect(await createInstallationToken(credentials, NOW, fetchFn)).toEqual({
      token: TOKEN,
      expiresAt: new Date('2027-01-05T13:00:00Z'),
    });
    expect(calls).toEqual([
      { method: 'GET', url: 'https://api.github.com/repos/YuriRFlp/gabarita/installation' },
      {
        method: 'POST',
        url: 'https://api.github.com/app/installations/9/access_tokens',
        body: JSON.stringify({ repositories: ['gabarita'] }),
      },
    ]);
  });

  it('does not ask for a token when the App has more power than the spec', async () => {
    const { calls, fetchFn } = fakeGitHub({ ...AGENT_PERMISSIONS, administration: 'write' });

    await expect(createInstallationToken(credentials, NOW, fetchFn)).rejects.toThrow(
      'administration: esperada nenhuma, encontrada write',
    );
    expect(calls).toHaveLength(1);
  });

  it('does not ask for a token when the App reaches every repository', async () => {
    const { calls, fetchFn } = fakeGitHub(AGENT_PERMISSIONS, { repository_selection: 'all' });

    await expect(createInstallationToken(credentials, NOW, fetchFn)).rejects.toThrow(
      'O App está em todos os repositórios',
    );
    expect(calls).toHaveLength(1);
  });

  it('fails with only the status when GitHub refuses', async () => {
    const { fetchFn } = fakeGitHub(AGENT_PERMISSIONS, { status: 401 });

    await expect(createInstallationToken(credentials, NOW, fetchFn)).rejects.toThrow(
      /^O GitHub respondeu 401 a GET \/repos\/YuriRFlp\/gabarita\/installation$/,
    );
  });
});

describe('SPEC-025 § 5.2 — loginWithToken', () => {
  const ok = { code: 0, stdout: '', stderr: '' };

  beforeEach(() => {
    vi.stubEnv('GH_TOKEN', undefined);
    vi.stubEnv('GITHUB_TOKEN', undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('sends the token through stdin, never as an argument or a variable', async () => {
    const run = vi.fn<CommandRunner>().mockResolvedValue(ok);

    await loginWithToken(TOKEN, run);

    expect(run.mock.calls.map(([command, args]) => [command, ...args].join(' '))).toEqual([
      'gh auth login --hostname github.com --git-protocol https --with-token',
      'gh auth setup-git --hostname github.com',
    ]);
    expect(run.mock.calls.map(([, , options]) => options?.input)).toEqual([TOKEN, undefined]);
    expect(run.mock.calls.map(([, , options]) => options?.env)).toEqual([undefined, undefined]);
  });

  it.each(['GH_TOKEN', 'GITHUB_TOKEN'])('refuses to log in while %s is set', async (name) => {
    vi.stubEnv(name, 'outro');
    const run = vi.fn<CommandRunner>().mockResolvedValue(ok);

    await expect(loginWithToken(TOKEN, run)).rejects.toThrow(`Tire ${name} do ambiente`);
    expect(run).not.toHaveBeenCalled();
  });

  it('stops at the first failure, without the token in the message', async () => {
    const run = vi.fn<CommandRunner>().mockResolvedValue({ ...ok, code: 1, stderr: `x ${TOKEN}` });

    await expect(loginWithToken(TOKEN, run)).rejects.toThrow(/^gh auth login falhou: x \*\*\*$/);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('SPEC-025 § 5.2 — readCredentials', () => {
  let directory: string;
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'gabarita-agent-'));
    await writeFile(join(directory, 'client-id'), 'Iv23_TESTE\n');
    await writeFile(join(directory, 'private-key.pem'), pem, { mode: 0o600 });
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  it('reads the client ID and the key in the format that GitHub gives', async () => {
    const read = await readCredentials(directory);

    expect(read.clientId).toBe('Iv23_TESTE');
    expect(read.privateKey.equals(privateKey)).toBe(true);
  });

  it('refuses a key that other users can read', async () => {
    await chmod(join(directory, 'private-key.pem'), 0o644);

    await expect(readCredentials(directory)).rejects.toThrow('chmod 600');
  });

  it('refuses an empty client ID', async () => {
    await writeFile(join(directory, 'client-id'), '\n');

    await expect(readCredentials(directory)).rejects.toThrow('client-id está vazio');
  });
});
