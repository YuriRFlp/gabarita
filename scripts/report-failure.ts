import { fileURLToPath } from 'node:url';

export const ISSUE_TITLE = 'Falha em produção';
// Only an issue opened by the workflow counts: anyone can open one with this title in a public repo.
const AUTHOR = 'github-actions[bot]';

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

type Input = {
  apiUrl: string;
  serverUrl: string;
  /** `owner/name`. */
  repository: string;
  runId: string;
  token: string;
};

type Issue = { number: number; title: string; pull_request?: unknown };

export type Report = { action: 'opened' | 'commented'; issue: number };

/**
 * Opens the issue of a production failure, or comments on the one still open. The text is only the
 * link of the run: the repository is public (SPEC-025 CA-3).
 */
export async function reportFailure(input: Input, fetchFn: FetchFn): Promise<Report> {
  const { apiUrl, serverUrl, repository, runId, token } = input;

  async function request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
    const response = await fetchFn(`${apiUrl}/repos/${repository}/issues${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} issues`);
    return response.json();
  }

  const query = new URLSearchParams({ state: 'open', creator: AUTHOR, per_page: '100' });
  const open = (await request('GET', `?${query}`)) as Issue[];
  const existing = open.find((issue) => issue.title === ISSUE_TITLE && !issue.pull_request);
  const body = `${serverUrl}/${repository}/actions/runs/${runId}`;

  if (existing) {
    await request('POST', `/${existing.number}/comments`, { body });
    return { action: 'commented', issue: existing.number };
  }
  const [owner] = repository.split('/');
  const created = (await request('POST', '', {
    title: ISSUE_TITLE,
    body,
    assignees: [owner],
  })) as Issue;
  return { action: 'opened', issue: created.number };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável ausente: ${name}`);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { action, issue } = await reportFailure(
    {
      apiUrl: requireEnv('GITHUB_API_URL'),
      serverUrl: requireEnv('GITHUB_SERVER_URL'),
      repository: requireEnv('GITHUB_REPOSITORY'),
      runId: requireEnv('GITHUB_RUN_ID'),
      token: requireEnv('GITHUB_TOKEN'),
    },
    fetch,
  );
  console.log(action === 'opened' ? `Issue #${issue} aberta.` : `Issue #${issue} comentada.`);
}
