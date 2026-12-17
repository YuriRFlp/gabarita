import { afterEach, describe, expect, it, vi } from 'vitest';
import { END_SESSION_TIMEOUT_MS, endSession, LOGOUT_ENDPOINT } from './end-session';

function answering(status: number) {
  return vi.fn<typeof fetch>(async () => new Response(status === 204 ? null : '{}', { status }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('endSession (SPEC-021 CA-33, CA-34)', () => {
  it('posts to the logout route with the session cookie and no cache', async () => {
    const fetcher = answering(204);

    await endSession({ fetcher });

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(LOGOUT_ENDPOINT);
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [204, 'ended'],
    [401, 'ended'],
    [403, 'failed'],
    [500, 'failed'],
    [503, 'failed'],
    [200, 'failed'],
  ] as const)('reads %i as %s', async (status, result) => {
    await expect(endSession({ fetcher: answering(status) })).resolves.toBe(result);
  });

  it('reads a request rejected by the network as offline', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    await expect(endSession({ fetcher })).resolves.toBe('offline');
  });

  it('aborts at the deadline and reads it as failed, not offline', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          signal = init?.signal ?? undefined;
          signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );

    const result = endSession({ fetcher });
    await vi.advanceTimersByTimeAsync(END_SESSION_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe('failed');
    expect(signal?.aborted).toBe(true);
  });

  it('defaults to a 10 s deadline (Q17)', () => {
    expect(END_SESSION_TIMEOUT_MS).toBe(10_000);
  });
});
