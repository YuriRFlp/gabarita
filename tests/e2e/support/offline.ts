import { expect, type Page } from '@playwright/test';

// What the device keeps for offline review (SPEC-021), read from inside the page.

export type StoredSnapshot = {
  userId: string;
  cards: Array<{
    card: {
      id: string;
      fsrs: {
        due: string;
        stability: number;
        difficulty: number;
        scheduledDays: number;
        reps: number;
        lapses: number;
        state: number;
        lastReview: string | null;
      };
    };
  }>;
};

export type StoredPending = {
  userId: string;
  events: Array<{
    id: string;
    cardId: string;
    rating: number;
    reviewedAt: Date;
    expectedLastReview: Date | null;
  }>;
};

/** Never creates the database: an empty one of version 1 would break the app's own upgrade. */
async function readStored(page: Page, key: string): Promise<unknown> {
  return page.evaluate(async (storedKey) => {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === 'gabarita')) return null;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('gabarita');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Could not open the database.'));
    });
    try {
      if (!db.objectStoreNames.contains('review')) return null;
      return await new Promise<unknown>((resolve, reject) => {
        const request = db.transaction('review').objectStore('review').get(storedKey);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(new Error('Could not read the database.'));
      });
    } finally {
      db.close();
    }
  }, key);
}

export async function readSnapshot(page: Page): Promise<StoredSnapshot | null> {
  return (await readStored(page, 'snapshot')) as StoredSnapshot | null;
}

export async function readPending(page: Page): Promise<StoredPending | null> {
  return (await readStored(page, 'pending')) as StoredPending | null;
}

export async function databaseNames(page: Page): Promise<Array<string | undefined>> {
  return page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name));
}

/** Every cache of the origin with the path (and query) of each entry. */
export async function cacheEntries(page: Page): Promise<Record<string, string[]>> {
  return page.evaluate(async () => {
    const entries: Record<string, string[]> = {};
    for (const name of await caches.keys()) {
      const requests = await (await caches.open(name)).keys();
      entries[name] = requests.map(({ url }) => url.slice(location.origin.length));
    }
    return entries;
  });
}

export async function cachedShellHtml(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const response = await caches.match('/review/offline');
    return response ? response.text() : null;
  });
}

/** The /_next/static/ files the cached shell references that are not cached; null without shell. */
async function missingShellAssets(page: Page): Promise<string[] | null> {
  return page.evaluate(async () => {
    const shell = await caches.match('/review/offline');
    if (!shell) return null;
    const html = await shell.text();
    const urls = html.match(/\/_next\/static\/[^"'\s\\<>()]+/g) ?? [];
    const missing: string[] = [];
    for (const url of new Set(urls.map((entry) => entry.replaceAll('&amp;', '&')))) {
      if (!(await caches.match(url))) missing.push(url);
    }
    return urls.length === 0 ? ['no static file referenced'] : missing;
  });
}

/**
 * Waits for what /review leaves on the device: an active service worker controlling the page, the
 * snapshot with `cards` cards and the complete offline shell.
 */
export async function waitForOfflineReady(
  page: Page,
  expected: { userId: string; cards: number },
): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  await expect
    .poll(async () => {
      const snapshot = await readSnapshot(page);
      return snapshot && { userId: snapshot.userId, cards: snapshot.cards.length };
    })
    .toEqual(expected);
  await expect.poll(() => missingShellAssets(page)).toEqual([]);
}

/**
 * Collects uncaught errors and console errors, which is where React reports hydration failures.
 * Requests that fail because the network is off are expected and left out.
 */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (message.text().startsWith('Failed to load resource')) return;
    errors.push(message.text());
  });
  return errors;
}
