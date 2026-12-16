// A small in-memory IndexedDB for tests: key-value object stores, versioned databases and
// transactions that finish once their queued requests (including those queued by callbacks) run.

type Store = Map<string, unknown>;
type Database = { version: number; stores: Map<string, Store> };

type Op = () => unknown;

function fakeRequest<T>() {
  return {
    result: undefined as T | undefined,
    error: null as DOMException | null,
    onsuccess: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onupgradeneeded: null as (() => void) | null,
    onblocked: null as (() => void) | null,
  };
}

export type FakeIdb = IDBFactory & {
  /** Names of the databases that exist now. */
  names(): string[];
  /** Raw content of a store, for assertions. */
  dump(database: string, store: string): Record<string, unknown>;
};

export function createFakeIdb(): FakeIdb {
  const databases = new Map<string, Database>();

  function connect(name: string, database: Database) {
    const connection = {
      onversionchange: null as (() => void) | null,
      objectStoreNames: {
        contains: (store: string) => database.stores.has(store),
      },
      createObjectStore: (store: string) => {
        database.stores.set(store, new Map());
      },
      close: () => undefined,
      transaction(storeName: string, mode: 'readonly' | 'readwrite') {
        const store = database.stores.get(storeName);
        if (!store) throw new DOMException('No such store', 'NotFoundError');
        const backup = mode === 'readwrite' ? new Map(store) : null;
        const queue: Array<{ op: Op; request: ReturnType<typeof fakeRequest> }> = [];
        const transaction = {
          error: null as DOMException | null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          aborted: false,
          abort() {
            transaction.aborted = true;
            if (backup) {
              store.clear();
              for (const [key, value] of backup) store.set(key, value);
            }
            setTimeout(() => transaction.onabort?.(), 0);
          },
          objectStore() {
            const enqueue = (op: Op) => {
              const request = fakeRequest<unknown>();
              queue.push({ op, request });
              return request;
            };
            return {
              get: (key: string) => enqueue(() => structuredClone(store.get(key))),
              put: (value: unknown, key: string) =>
                enqueue(() => {
                  store.set(key, structuredClone(value));
                  return key;
                }),
              delete: (key: string) => enqueue(() => store.delete(key)),
            };
          },
        };
        setTimeout(() => {
          while (queue.length > 0 && !transaction.aborted) {
            const next = queue.shift();
            if (!next) break;
            next.request.result = next.op();
            next.request.onsuccess?.();
          }
          if (!transaction.aborted) transaction.oncomplete?.();
        }, 0);
        return transaction;
      },
    };
    void name;
    return connection;
  }

  const factory = {
    open(name: string, version = 1) {
      const request = fakeRequest<ReturnType<typeof connect>>();
      setTimeout(() => {
        let database = databases.get(name);
        const upgrading = !database || database.version < version;
        if (!database) {
          database = { version, stores: new Map() };
          databases.set(name, database);
        } else {
          database.version = Math.max(database.version, version);
        }
        request.result = connect(name, database);
        if (upgrading) request.onupgradeneeded?.();
        request.onsuccess?.();
      }, 0);
      return request;
    },
    deleteDatabase(name: string) {
      const request = fakeRequest<undefined>();
      setTimeout(() => {
        databases.delete(name);
        request.onsuccess?.();
      }, 0);
      return request;
    },
    names: () => [...databases.keys()],
    dump: (database: string, store: string) =>
      Object.fromEntries(databases.get(database)?.stores.get(store) ?? []),
  };
  return factory as unknown as FakeIdb;
}
