import { describe, expect, it } from 'vitest';
import { ISSUE_TITLE, reportFailure } from './report-failure.ts';

const TOKEN = 'ghs_TOKEN_DE_TESTE';
const RUN_URL = 'https://github.com/dono/gabarita/actions/runs/42';
const ISSUES = 'https://api.github.com/repos/dono/gabarita/issues';
const input = {
  apiUrl: 'https://api.github.com',
  serverUrl: 'https://github.com',
  repository: 'dono/gabarita',
  runId: '42',
  token: TOKEN,
};

type Call = { method: string; url: string; body: unknown };

function fakeGitHub(open: unknown[], statuses: { get?: number; post?: number } = {}) {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body: unknown = init?.body === undefined ? undefined : JSON.parse(String(init.body));
    calls.push({ method, url, body });
    return method === 'GET'
      ? Response.json(open, { status: statuses.get ?? 200 })
      : Response.json({ number: 7, title: ISSUE_TITLE }, { status: statuses.post ?? 201 });
  };
  return { calls, fetchFn };
}

describe('SPEC-025 CA-3 — reportFailure', () => {
  it('opens the issue, assigned to the owner, with only the link of the run', async () => {
    const { calls, fetchFn } = fakeGitHub([]);

    expect(await reportFailure(input, fetchFn)).toEqual({ action: 'opened', issue: 7 });

    expect(calls.at(-1)).toEqual({
      method: 'POST',
      url: ISSUES,
      body: { title: 'Falha em produção', body: RUN_URL, assignees: ['dono'] },
    });
  });

  it('comments on the issue still open, with only the link of the run', async () => {
    const { calls, fetchFn } = fakeGitHub([
      { number: 2, title: 'Outro assunto' },
      { number: 3, title: ISSUE_TITLE },
    ]);

    expect(await reportFailure(input, fetchFn)).toEqual({ action: 'commented', issue: 3 });

    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({
      method: 'POST',
      url: `${ISSUES}/3/comments`,
      body: { body: RUN_URL },
    });
  });

  it('looks only at open issues created by the workflow', async () => {
    const { calls, fetchFn } = fakeGitHub([]);

    await reportFailure(input, fetchFn);

    const { searchParams } = new URL(calls[0]!.url);
    expect(searchParams.get('state')).toBe('open');
    expect(searchParams.get('creator')).toBe('github-actions[bot]');
  });

  it('does not take a pull request with the same title for the issue', async () => {
    const { fetchFn } = fakeGitHub([{ number: 3, title: ISSUE_TITLE, pull_request: {} }]);

    expect((await reportFailure(input, fetchFn)).action).toBe('opened');
  });

  it.each([
    ['the search', { get: 500 }],
    ['the creation', { post: 403 }],
  ])('fails, without the token in the message, when GitHub refuses %s', async (_case, statuses) => {
    const { fetchFn } = fakeGitHub([], statuses);

    const error = await reportFailure(input, fetchFn).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(TOKEN);
  });
});
