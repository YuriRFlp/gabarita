import { deleteDb } from './idb';

/** The one IndexedDB database of the app (SPEC-021). */
export const OFFLINE_DB_NAME = 'gabarita';
export const OFFLINE_CACHE_PREFIX = 'gabarita-';

/** Holds a new value after each clearing: localStorage is what every tab of the origin sees. */
export const CLEARING_MARK_KEY = 'gabarita.offline-cleared';

// Also counted in memory, for a browser that refuses localStorage.
let clearings = 0;

function readMark(): string | null {
  try {
    return globalThis.localStorage?.getItem(CLEARING_MARK_KEY) ?? null;
  } catch {
    return null;
  }
}

function markClearing(): void {
  clearings += 1;
  try {
    globalThis.localStorage?.setItem(CLEARING_MARK_KEY, crypto.randomUUID());
  } catch (error) {
    console.error('offline data: other tabs were not told of the clearing', error);
  }
}

/**
 * Tells whether the device's data was cleared, in this tab or another, after this call. What was
 * requested before "Sair" can arrive after it, and must not be stored back (CA-16).
 */
export function watchOfflineClearing(): () => boolean {
  const atStart = clearings;
  const markAtStart = readMark();
  return () => clearings !== atStart || readMark() !== markAtStart;
}

type Workers = Pick<ServiceWorkerContainer, 'getRegistration'>;

/** A worker from before this message never answers: the wait must not hold the way to the login. */
const WORKER_ANSWER_MS = 1000;

async function askWorkerToClear(workers: Workers | undefined, port: MessagePort): Promise<boolean> {
  const worker = (await workers?.getRegistration())?.active;
  worker?.postMessage({ type: 'clear-offline-shell' }, [port]);
  return Boolean(worker);
}

/**
 * Stops a shell refresh still running in the service worker, which would store its cache again
 * after the clearing (CA-16). Resolves without an answer too: the caches are deleted either way.
 */
async function stopShellRefresh(workers: Workers | undefined): Promise<void> {
  const { port1, port2 } = new MessageChannel();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(resolve, WORKER_ANSWER_MS);
      port1.onmessage = () => resolve();
      askWorkerToClear(workers, port2).then((asked) => {
        if (!asked) resolve();
      }, reject);
    });
  } finally {
    clearTimeout(timer);
    port1.close();
  }
}

/**
 * Everything the device keeps for offline review: the database and the service worker caches.
 * Runs once the server has ended the session (SPEC-021 § 11.3). Each part is tried even if the
 * other fails.
 */
export async function clearOfflineData(
  env: { factory?: IDBFactory; caches?: CacheStorage; workers?: Workers } = {},
): Promise<void> {
  markClearing();
  const storage = env.caches ?? globalThis.caches;
  const workers = env.workers ?? globalThis.navigator?.serviceWorker;
  const clearing = [
    deleteDb(OFFLINE_DB_NAME, env.factory),
    storage
      ? stopShellRefresh(workers)
          .catch((error: unknown) => console.error('offline data: worker not told', error))
          .then(() => storage.keys())
          .then((names) =>
            Promise.all(
              names
                .filter((name) => name.startsWith(OFFLINE_CACHE_PREFIX))
                .map((n) => storage.delete(n)),
            ),
          )
      : Promise.resolve(),
  ];
  const results = await Promise.allSettled(clearing);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}
