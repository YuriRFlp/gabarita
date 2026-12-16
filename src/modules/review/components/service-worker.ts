/** Only in the production build: in development a cached shell would hide the changes. */
export function registerServiceWorker(): void {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .catch((error: unknown) => console.error('service worker not registered', error));
}

/** Asks the worker to download the offline shell again, with the current build and theme. */
export async function refreshOfflineShell(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.ready;
  registration.active?.postMessage({ type: 'refresh-offline-shell' });
}
