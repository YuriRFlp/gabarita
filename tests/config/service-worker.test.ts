import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://app.test';
const SOURCE = readFileSync('public/sw.js', 'utf8');
const SHELL_HTML = `<link href="/_next/static/css/a.css"><script src="/_next/static/chunks/b.js"></script>
<script>self.x.push("[\\"/_next/static/chunks/c.js\\"]")</script>`;

type Listener = (event: Record<string, unknown>) => void;

let listeners: Record<string, Listener>;
let stored: Map<string, Map<string, Response>>;
let fetched: string[];
let network: (url: string) => Response | Promise<Response>;
let clock: number;
let beforeOpen: () => Promise<void>;

const pathOf = (input: string | { url: string }) => {
  const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
  return url.pathname + url.search;
};

beforeEach(() => {
  listeners = {};
  stored = new Map();
  fetched = [];
  clock = 1000;
  beforeOpen = async () => undefined;
  network = (url) =>
    new Response(url === '/review/offline' ? SHELL_HTML : 'asset', {
      headers: { 'Content-Type': url === '/review/offline' ? 'text/html' : 'text/plain' },
    });

  const caches = {
    keys: async () => [...stored.keys()],
    delete: async (name: string) => stored.delete(name),
    match: async (request: string | { url: string }, options?: { ignoreSearch: boolean }) => {
      const path = pathOf(request);
      const key = options?.ignoreSearch ? path.split('?')[0]! : path;
      return [...stored.values()].find((entries) => entries.has(key))?.get(key);
    },
    open: async (name: string) => {
      await beforeOpen();
      const entries = stored.get(name) ?? new Map<string, Response>();
      stored.set(name, entries);
      return {
        put: async (url: string, response: Response) => void entries.set(url, response),
        match: async (request: string | { url: string }, options?: { ignoreSearch: boolean }) => {
          const path = pathOf(request);
          return entries.get(options?.ignoreSearch ? path.split('?')[0]! : path);
        },
      };
    },
  };

  runInNewContext(SOURCE, {
    self: {
      addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
      location: { origin: ORIGIN },
      skipWaiting: () => undefined,
      clients: { claim: async () => undefined },
    },
    caches,
    fetch: (input: string | { url: string }, options?: { signal?: AbortSignal }) => {
      fetched.push(pathOf(input));
      return new Promise<Response>((resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(options.signal!.reason as Error));
        Promise.resolve(pathOf(input)).then(network).then(resolve, reject);
      });
    },
    AbortController,
    Response,
    URL,
    Date: { now: () => (clock += 1) },
  });
});

async function send(type: string, ports: Array<{ postMessage: (m: string) => void }> = []) {
  let work: Promise<unknown> = Promise.resolve();
  listeners.message!({
    data: { type },
    ports,
    waitUntil: (promise: Promise<unknown>) => (work = promise),
  });
  await work;
}

const refresh = () => send('refresh-offline-shell');

function request(path: string, mode = 'navigate', method = 'GET') {
  let response: Promise<Response> | undefined;
  listeners.fetch!({
    request: { url: new URL(path, ORIGIN).href, mode, method },
    respondWith: (promise: Promise<Response>) => (response = promise),
  });
  return response;
}

const offline = () => {
  network = () => {
    throw new TypeError('offline');
  };
};

const cachedPaths = () => [...stored.values()].flatMap((entries) => [...entries.keys()]).sort();

describe('public/sw.js (SPEC-021 CA-13, CA-14, CA-17)', () => {
  it('caches only the offline shell and the static files it references', async () => {
    await refresh();

    expect(cachedPaths()).toEqual([
      '/_next/static/chunks/b.js',
      '/_next/static/chunks/c.js',
      '/_next/static/css/a.css',
      '/review/offline',
    ]);
  });

  it('replaces the previous cache as a whole', async () => {
    await refresh();
    await refresh();

    expect([...stored.keys()]).toEqual(['gabarita-offline-1002']);
  });

  it('keeps the previous shell when a static file cannot be fetched', async () => {
    await refresh();
    const online = network;
    network = (url) => (url.endsWith('b.js') ? new Response('', { status: 404 }) : online(url));

    await expect(refresh()).rejects.toThrow('Could not cache');

    expect([...stored.keys()]).toEqual(['gabarita-offline-1001']);
  });

  it.each([
    ['the shell', '/review/offline'],
    ['a static file', '/_next/static/chunks/b.js'],
  ])('stores nothing when "Sair" arrives while %s is on its way (CA-16)', async (_case, held) => {
    const online = network;
    let answer: () => void = () => {};
    const released = new Promise<void>((resolve) => (answer = resolve));
    network = async (url) => {
      if (url === held) await released;
      return online(url);
    };
    const refreshing = refresh();
    await expect.poll(() => fetched).toContain(held);
    const answers: string[] = [];

    await send('clear-offline-shell', [{ postMessage: (message) => answers.push(message) }]);

    expect(answers).toEqual(['cleared']);
    expect(stored.size).toBe(0);
    answer();
    await refreshing;
    expect(stored.size).toBe(0);
  });

  it('answers "Sair" only after a cache being created is gone (CA-16)', async () => {
    let open: () => void = () => {};
    const released = new Promise<void>((resolve) => (open = resolve));
    const opening = vi.fn(() => released);
    beforeOpen = opening;
    const refreshing = refresh();
    await expect.poll(() => opening.mock.calls.length).toBe(1);
    const storedOnAnswer: number[] = [];

    const clearing = send('clear-offline-shell', [
      { postMessage: () => storedOnAnswer.push(stored.size) },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(storedOnAnswer).toEqual([]);

    open();
    await Promise.all([clearing, refreshing]);
    expect(storedOnAnswer).toEqual([0]);
    expect(stored.size).toBe(0);
  });

  it('empties the stored shell on "Sair" and can store it again later', async () => {
    await refresh();
    await send('clear-offline-shell');
    expect(stored.size).toBe(0);

    await refresh();
    expect(stored.size).toBe(1);
  });

  it.each([
    ['an error page', () => new Response('x', { status: 500 })],
    ['something that is not HTML', () => new Response('{}')],
  ])('does not cache %s as the shell', async (_case, answer) => {
    network = answer;

    await refresh();

    expect(stored.size).toBe(0);
  });

  it.each([
    ['/review', '/review/offline'],
    ['/review?card=1&reveal=1', '/review/offline'],
    ['/topics', '/review/offline?from=other'],
    ['/reviewers', '/review/offline?from=other'],
  ])('redirects an offline navigation to %s to the shell', async (path, target) => {
    await refresh();
    offline();

    const response = await request(path)!;

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(ORIGIN + target);
  });

  it('serves the cached shell for its own address, with any query', async () => {
    await refresh();
    offline();

    const response = await request('/review/offline?from=other')!;

    expect(await response.text()).toBe(SHELL_HTML);
  });

  it('keeps serving the previous shell when the network drops during a refresh (CA-14)', async () => {
    await refresh();
    const [complete] = stored.keys();
    let drop: () => void = () => {};
    const dropped = new Promise<void>((resolve) => (drop = resolve));
    const online = network;
    network = async (url) => {
      if (url.startsWith('/_next/static/')) {
        await dropped;
        throw new TypeError('offline');
      }
      return online(url);
    };
    fetched = [];
    const refreshing = refresh().catch(() => undefined);
    await expect.poll(() => fetched).toContain('/_next/static/chunks/b.js');
    offline();

    // Only the complete cache may answer: the new one is about to be deleted.
    expect([...stored].filter(([, entries]) => entries.has('/review/offline'))).toHaveLength(1);
    const during = request('/review/offline')!;
    drop();
    expect(await (await during).text()).toBe(SHELL_HTML);

    await refreshing;
    expect([...stored.keys()]).toEqual([complete]);
    expect((await request('/review')!).status).toBe(302);
  });

  it('does not create a cache by reading one that is being deleted (CA-14)', async () => {
    await refresh();
    const opened = vi.fn(async () => undefined);
    beforeOpen = opened;
    offline();

    await request('/review/offline');

    expect(opened).not.toHaveBeenCalled();
  });

  it.each(['/review', '/review/offline'])(
    'lets the network error through for %s when there is no shell',
    async (path) => {
      offline();

      await expect(request(path)).rejects.toThrow('offline');
    },
  );

  it('uses the network for a navigation while online and stores nothing', async () => {
    await request('/review');

    expect(fetched).toEqual(['/review']);
    expect(cachedPaths()).toEqual([]);
  });

  it('serves a cached static file, and fetches without storing one that is not cached', async () => {
    await refresh();
    fetched = [];

    await request('/_next/static/chunks/b.js', 'no-cors');
    await request('/_next/static/chunks/other.js', 'no-cors');

    expect(fetched).toEqual(['/_next/static/chunks/other.js']);
    expect(cachedPaths()).not.toContain('/_next/static/chunks/other.js');
  });

  it.each([
    ['API calls', '/api/review/snapshot', 'cors', 'GET'],
    ['posts', '/review', 'navigate', 'POST'],
    ['other origins', 'https://other.test/x', 'cors', 'GET'],
  ])('does not touch %s', (_case, path, mode, method) => {
    expect(request(path, mode, method)).toBeUndefined();
  });
});
