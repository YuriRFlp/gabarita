import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeIdb } from '#factories/fake-idb';
import { OTHER_USER_ID, USER_ID, cardId, makeSnapshot } from '#factories/offline-snapshot';
import { clearOfflineData } from '@/shared/utils/offline-storage';
import { OfflineSync } from './OfflineSync';
import { addPendingEvent, readPendingEvents, readSnapshot } from './offline-store';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

let status: string;
let calls: string[];

beforeEach(() => {
  status = 'applied';
  calls = [];
  refresh.mockReset();
  vi.stubGlobal('indexedDB', createFakeIdb());
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push(url);
    if (url === '/api/review/snapshot') return Response.json(makeSnapshot(2));
    const body = JSON.parse(String(init?.body)) as { events: Array<{ id: string }> };
    return Response.json({ results: body.events.map(({ id }) => ({ id, status })) });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pending = (userId: string, id: string) =>
  addPendingEvent(userId, {
    id,
    cardId: cardId(1),
    rating: 3,
    reviewedAt: new Date(),
    expectedLastReview: null,
  });

describe('OfflineSync (CA-9, CA-12, CA-13, CA-16)', () => {
  it('sends what is pending, refreshes the page and then downloads the snapshot', async () => {
    await pending(USER_ID, 'a');

    render(<OfflineSync userId={USER_ID} />);

    await waitFor(async () => expect(await readSnapshot()).not.toBeNull());
    expect(calls).toEqual(['/api/review/sync', '/api/review/snapshot']);
    expect(refresh).toHaveBeenCalledOnce();
    expect(await readPendingEvents(USER_ID)).toEqual([]);
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
  });

  it.each([
    ['stale', '1 revisão ignorada: o cartão foi avaliado em outra aba ou aparelho.'],
    ['rejected', '1 revisão ignorada: o relógio do aparelho estava adiantado.'],
    ['not_found', '1 revisão ignorada: cartão não encontrado.'],
  ])('warns about a %s review without refreshing the page', async (result, message) => {
    status = result;
    await pending(USER_ID, 'a');

    render(<OfflineSync userId={USER_ID} />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("discards another account's reviews and says so, without sending them", async () => {
    await pending(OTHER_USER_ID, 'a');
    await pending(OTHER_USER_ID, 'b');

    render(<OfflineSync userId={USER_ID} />);

    expect(
      await screen.findByText('2 revisões de outra conta foram descartadas.'),
    ).toBeInTheDocument();
    await waitFor(async () => expect((await readSnapshot())?.userId).toBe(USER_ID));
    expect(calls).not.toContain('/api/review/sync');
  });

  it('does not store a snapshot of another account', async () => {
    render(<OfflineSync userId={OTHER_USER_ID} />);

    await waitFor(() => expect(calls).toContain('/api/review/snapshot'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(await readSnapshot()).toBeNull();
  });

  it('does not store a snapshot that arrives after the data was cleared by "Sair"', async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal('fetch', (url: string) => {
      calls.push(url);
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    });
    render(<OfflineSync userId={USER_ID} />);
    await waitFor(() => expect(calls).toEqual(['/api/review/snapshot']));

    await clearOfflineData();
    await act(async () => {
      answer(Response.json(makeSnapshot(2)));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(await readSnapshot()).toBeNull();
  });

  it('writes nothing back when "Sair" clears the device while sending', async () => {
    await pending(USER_ID, 'a');
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (url === '/api/review/snapshot') return Response.json(makeSnapshot(2));
      await clearOfflineData();
      return Response.json({ results: [{ id: 'a', status: 'applied' }] });
    });

    render(<OfflineSync userId={USER_ID} />);

    await waitFor(() => expect(calls).toContain('/api/review/snapshot'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(refresh).not.toHaveBeenCalled();
    expect(await readSnapshot()).toBeNull();
  });

  it('downloads again when the page is hidden', async () => {
    render(<OfflineSync userId={USER_ID} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    act(() => void document.dispatchEvent(new Event('visibilitychange')));

    await waitFor(() => expect(calls).toHaveLength(2));
  });
});
