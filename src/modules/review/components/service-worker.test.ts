import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshOfflineShell, registerServiceWorker } from './service-worker';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stubWorker() {
  const postMessage = vi.fn();
  const register = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', {
    serviceWorker: { register, ready: Promise.resolve({ active: { postMessage } }) },
  });
  return { register, postMessage };
}

describe('service worker registration (CA-13)', () => {
  it('registers and refreshes the shell in the production build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { register, postMessage } = stubWorker();

    registerServiceWorker();
    await refreshOfflineShell();

    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/', updateViaCache: 'none' });
    expect(postMessage).toHaveBeenCalledWith({ type: 'refresh-offline-shell' });
  });

  it('does nothing outside production', async () => {
    const { register, postMessage } = stubWorker();

    registerServiceWorker();
    await refreshOfflineShell();

    expect(register).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });
});
