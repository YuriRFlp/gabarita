import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeIdb } from '#factories/fake-idb';
import { openDb } from './idb';
import {
  CLEARING_MARK_KEY,
  OFFLINE_DB_NAME,
  clearOfflineData,
  watchOfflineClearing,
} from './offline-storage';

function fakeCaches(names: string[]) {
  const deleted: string[] = [];
  const storage = {
    keys: async () => names,
    delete: async (name: string) => {
      deleted.push(name);
      return true;
    },
  } as unknown as CacheStorage;
  return { storage, deleted };
}

describe('clearOfflineData', () => {
  it('deletes the database and only the gabarita-* caches', async () => {
    const factory = createFakeIdb();
    (await openDb({ name: OFFLINE_DB_NAME, version: 1, stores: ['review'], factory })).close();
    const { storage, deleted } = fakeCaches(['gabarita-offline-1', 'other-cache']);

    await clearOfflineData({ factory, caches: storage });

    expect(factory.names()).toEqual([]);
    expect(deleted).toEqual(['gabarita-offline-1']);
  });

  it('still clears the caches when the database cannot be deleted, then reports it', async () => {
    const { storage, deleted } = fakeCaches(['gabarita-offline-1']);
    const broken = {
      deleteDatabase: () => {
        throw new Error('blocked by the browser');
      },
    } as unknown as IDBFactory;

    await expect(clearOfflineData({ factory: broken, caches: storage })).rejects.toThrow();
    expect(deleted).toEqual(['gabarita-offline-1']);
  });
});

describe('watchOfflineClearing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubLocalStorage() {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    });
    return values;
  }

  it('notices a clearing of this tab', async () => {
    stubLocalStorage();
    const cleared = watchOfflineClearing();
    expect(cleared()).toBe(false);

    await clearOfflineData({ factory: createFakeIdb() });

    expect(cleared()).toBe(true);
    expect(watchOfflineClearing()()).toBe(false);
  });

  it('notices a clearing made by another tab', async () => {
    const values = stubLocalStorage();
    const cleared = watchOfflineClearing();

    // A second copy of the module stands for the other tab: only localStorage is shared.
    vi.resetModules();
    const otherTab = await import('./offline-storage');
    await otherTab.clearOfflineData({ factory: createFakeIdb() });

    expect(values.has(CLEARING_MARK_KEY)).toBe(true);
    expect(cleared()).toBe(true);
  });

  it('still works in its own tab when localStorage is refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const refuse = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    const cleared = watchOfflineClearing();

    await clearOfflineData({ factory: createFakeIdb() });

    expect(cleared()).toBe(true);
  });
});
