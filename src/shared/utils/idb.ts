/**
 * A minimal IndexedDB wrapper: object stores with out-of-line keys, used as key-value stores
 * (SPEC-021). No dependency; the factory is a parameter so tests can pass a fake.
 */

export type KeyValueDb = {
  get<T>(store: string, key: string): Promise<T | undefined>;
  put(store: string, key: string, value: unknown): Promise<void>;
  /**
   * Reads, changes and writes a key in one read-write transaction, so two tabs cannot lose each
   * other's update. `change` runs inside the transaction and must be synchronous; returning
   * `undefined` removes the key.
   */
  update<T>(store: string, key: string, change: (current: T | undefined) => unknown): Promise<void>;
  /** As `update`, over several keys of one store in the same transaction. */
  updateMany(
    store: string,
    keys: ReadonlyArray<string>,
    change: (current: ReadonlyArray<unknown>) => ReadonlyArray<unknown>,
  ): Promise<void>;
  delete(store: string, key: string): Promise<void>;
  close(): void;
};

export type OpenOptions = {
  name: string;
  version: number;
  stores: ReadonlyArray<string>;
  factory?: IDBFactory;
};

function defaultFactory(factory: IDBFactory | undefined): IDBFactory {
  const resolved = factory ?? globalThis.indexedDB;
  if (!resolved) throw new Error('IndexedDB is not available');
  return resolved;
}

function failure(error: DOMException | null, fallback: string): Error {
  return error ?? new Error(fallback);
}

function completion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(failure(transaction.error, 'IndexedDB transaction failed'));
    transaction.onabort = () => reject(failure(transaction.error, 'IndexedDB transaction aborted'));
  });
}

function updateMany(
  db: IDBDatabase,
  store: string,
  keys: ReadonlyArray<string>,
  change: (current: ReadonlyArray<unknown>) => ReadonlyArray<unknown>,
): Promise<void> {
  const transaction = db.transaction(store, 'readwrite');
  const done = completion(transaction);
  const objects = transaction.objectStore(store);
  const reads = keys.map((key) => objects.get(key));
  // Requests of a transaction succeed in order: the last one sees every value read.
  const last = reads.at(-1);
  if (last) {
    last.onsuccess = () => {
      try {
        const next = change(reads.map((read) => read.result));
        keys.forEach((key, index) => {
          if (next[index] === undefined) objects.delete(key);
          else objects.put(next[index], key);
        });
      } catch {
        transaction.abort();
      }
    };
  }
  return done;
}

function wrap(db: IDBDatabase): KeyValueDb {
  return {
    get<T>(store: string, key: string): Promise<T | undefined> {
      return new Promise((resolve, reject) => {
        const request = db.transaction(store, 'readonly').objectStore(store).get(key);
        request.onsuccess = () => resolve(request.result as T | undefined);
        request.onerror = () => reject(failure(request.error, 'IndexedDB read failed'));
      });
    },
    put(store, key, value) {
      const transaction = db.transaction(store, 'readwrite');
      const done = completion(transaction);
      transaction.objectStore(store).put(value, key);
      return done;
    },
    update<T>(store: string, key: string, change: (current: T | undefined) => unknown) {
      return updateMany(db, store, [key], ([current]) => [change(current as T | undefined)]);
    },
    updateMany: (store, keys, change) => updateMany(db, store, keys, change),
    delete(store, key) {
      const transaction = db.transaction(store, 'readwrite');
      const done = completion(transaction);
      transaction.objectStore(store).delete(key);
      return done;
    },
    close: () => db.close(),
  };
}

export function openDb({ name, version, stores, factory }: OpenOptions): Promise<KeyValueDb> {
  return new Promise((resolve, reject) => {
    const request = defaultFactory(factory).open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of stores) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Lets another tab delete or upgrade the database (logout clears it).
      db.onversionchange = () => db.close();
      resolve(wrap(db));
    };
    request.onerror = () => reject(failure(request.error, 'IndexedDB could not be opened'));
  });
}

/**
 * Deletes a database. A blocked deletion (a connection in another tab) finishes by itself when
 * that tab closes the connection, so it does not hold the caller.
 */
export function deleteDb(name: string, factory?: IDBFactory): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = defaultFactory(factory).deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
    request.onerror = () => reject(failure(request.error, 'IndexedDB could not be deleted'));
  });
}
