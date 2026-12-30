// Offline only for the review queue (ADR-024, ADR-027): caches the /review/offline document and the
// /_next/static/ files it references, and nothing else. No personal data, no business rule.
const SHELL_URL = '/review/offline';
const CACHE_PREFIX = 'gabarita-offline-';

self.addEventListener('install', () => self.skipWaiting());
// Claims the page that registered it, so the first visit is already covered.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function currentCache() {
  const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX)).sort();
  const latest = names.at(-1);
  return latest === undefined ? undefined : caches.open(latest);
}

async function fromCache(request, options) {
  const cache = await currentCache();
  return cache === undefined ? undefined : cache.match(request, options);
}

async function navigate(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    if (url.pathname === SHELL_URL) {
      const shell = await fromCache(SHELL_URL, { ignoreSearch: true });
      if (shell) return shell;
      throw error;
    }
    // Redirecting keeps the address and the rendered tree in agreement (ADR-027).
    if (!(await fromCache(SHELL_URL))) throw error;
    const inReview = url.pathname === '/review' || url.pathname.startsWith('/review/');
    const target = inReview ? SHELL_URL : `${SHELL_URL}?from=other`;
    return Response.redirect(new URL(target, self.location.origin).href, 302);
  }
}

function staticUrls(html) {
  const found = html.match(/\/_next\/static\/[^"'\s\\<>()]+/g) ?? [];
  return [...new Set(found.map((url) => url.replaceAll('&amp;', '&')))];
}

async function refreshShell(signal) {
  const response = await fetch(SHELL_URL, { credentials: 'same-origin', cache: 'no-store', signal });
  const type = response.headers.get('Content-Type') ?? '';
  // A redirect means the session ended: the previous shell stays.
  if (!response.ok || response.redirected || !type.includes('text/html')) return;
  const html = await response.clone().text();
  signal.throwIfAborted();

  const name = `${CACHE_PREFIX}${Date.now()}`;
  const cache = await caches.open(name);
  try {
    await cache.put(SHELL_URL, response);
    await Promise.all(
      staticUrls(html).map(async (url) => {
        const asset = await fetch(url, { signal });
        if (!asset.ok) throw new Error(`Could not cache ${url}`);
        await cache.put(url, asset);
      }),
    );
    signal.throwIfAborted();
  } catch (error) {
    await caches.delete(name);
    throw error;
  }

  const old = (await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX) && key < name);
  await Promise.all(old.map((key) => caches.delete(key)));
}

const refreshes = new Map();

function startRefresh() {
  const controller = new AbortController();
  const work = refreshShell(controller.signal)
    .catch((error) => {
      if (!controller.signal.aborted) throw error;
    })
    .finally(() => refreshes.delete(controller));
  refreshes.set(controller, work);
  return work;
}

// "Sair" empties the device: a refresh still running would store the shell again after it.
async function clearShell() {
  const running = [...refreshes.values()];
  for (const controller of refreshes.keys()) controller.abort();
  await Promise.allSettled(running);
  const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
  await Promise.all(names.map((name) => caches.delete(name)));
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'refresh-offline-shell') event.waitUntil(startRefresh());
  if (event.data?.type === 'clear-offline-shell') {
    event.waitUntil(clearShell().finally(() => event.ports[0]?.postMessage('cleared')));
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigate(request, url));
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(fromCache(request).then((cached) => cached ?? fetch(request)));
  }
});
