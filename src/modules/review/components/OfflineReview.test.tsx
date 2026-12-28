import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeIdb, type FakeIdb } from '#factories/fake-idb';
import { cardId, makeSnapshot } from '#factories/offline-snapshot';
import { OfflineReview } from './OfflineReview';
import { writeSnapshot } from './offline-store';

let idb: FakeIdb;
let online: boolean;
const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  idb = createFakeIdb();
  online = false;
  vi.stubGlobal('indexedDB', idb);
  vi.stubGlobal('fetch', fetcher);
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  fetcher.mockReset().mockRejectedValue(new TypeError('offline'));
  window.history.replaceState(null, '', '/review/offline');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const reveal = () => userEvent.click(screen.getByRole('button', { name: 'Mostrar resposta' }));
const rate = (label: string) =>
  userEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }));

type Stored = { events: Array<Record<string, unknown>> };
const storedEvents = () =>
  (idb.dump('gabarita', 'review').pending as Stored | undefined)?.events ?? [];

async function open(cards = 3) {
  await writeSnapshot(makeSnapshot(cards));
  render(<OfflineReview />);
  await screen.findByText('Frente fictícia 1');
}

describe('OfflineReview (CA-15)', () => {
  it('says that nothing was downloaded, under one h1', async () => {
    render(<OfflineReview />);

    expect(
      await screen.findByText(
        'Nada foi baixado para revisar sem conexão. Abra a Revisão com internet.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1, name: 'Revisão' })).toHaveLength(1);
  });

  it('shows the first card of the queue, the download time and no answer', async () => {
    await open();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Aprendendo 0 · Para revisar 3 · Novos 0')).toBeInTheDocument();
    expect(
      screen.getByText('Sem conexão: revisando o que foi baixado às 08h40.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Verso fictício 1')).not.toBeInTheDocument();
  });

  it('says why it is shown when another page was asked for', async () => {
    window.history.replaceState(null, '', '/review/offline?from=other');

    await open();

    expect(screen.getByText('Sem conexão: só a revisão funciona offline.')).toBeInTheDocument();
  });

  it('reveals with a button, without the network, and focuses the answer', async () => {
    await open();

    await reveal();

    expect(screen.getByText('Verso fictício 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resposta' })).toHaveFocus();
    expect(screen.getByRole('button', { name: /^Bom · \d/ })).toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('keeps three ratings on the device and moves through the queue', async () => {
    await open(4);

    for (const next of [2, 3, 4]) {
      await reveal();
      await rate('Bom');
      await screen.findByText(`Frente fictícia ${next}`);
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Conceito' })).toHaveFocus());
    }

    expect(screen.getByText('3 revisões aguardando envio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeInTheDocument();
    expect(storedEvents()).toHaveLength(3);
    expect(storedEvents()[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      cardId: cardId(1),
      rating: 3,
      reviewedAt: expect.any(Date),
      expectedLastReview: expect.any(Date),
    });
  });

  it('brings a failed card back and takes the focus to its front again', async () => {
    await open(1);
    await reveal();

    await rate('Errei');

    await screen.findByText('1 revisão aguardando envio');
    expect(screen.getByText('Frente fictícia 1')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Conceito' })).toHaveFocus());
  });

  it('says that everything downloaded was reviewed', async () => {
    await open(1);
    await reveal();

    await rate('Fácil');

    expect(await screen.findByText('Você revisou tudo o que foi baixado.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Fila de hoje' })).toHaveFocus(),
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps the card and reports when the rating cannot be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open(1);
    await reveal();
    vi.stubGlobal('indexedDB', undefined);

    await rate('Bom');

    expect(
      await screen.findByText('Não foi possível guardar a nota neste aparelho. Tente de novo.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Verso fictício 1')).toBeInTheDocument();
  });

  it('refuses a rating outside 1 to 4 without storing it', async () => {
    await open(1);
    await reveal();
    const good = screen.getByRole('button', { name: /^Bom/ });
    good.closest('form')!.querySelector<HTMLInputElement>('input[name="rating"]')!.value = '7';

    await userEvent.click(good);

    expect(
      await screen.findByText('Não foi possível registrar a nota. Recarregue a página.'),
    ).toBeInTheDocument();
    expect(storedEvents()).toEqual([]);
  });

  it('sends what is pending when the connection comes back', async () => {
    await open(2);
    await reveal();
    await rate('Bom');
    await screen.findByText('1 revisão aguardando envio');
    fetcher.mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { events: Array<{ id: string }> };
      return Response.json({ results: body.events.map(({ id }) => ({ id, status: 'applied' })) });
    });

    online = true;
    act(() => void window.dispatchEvent(new Event('online')));

    await waitFor(() =>
      expect(screen.queryByText('1 revisão aguardando envio')).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('link', { name: 'Voltar para a revisão online' })).toHaveAttribute(
      'href',
      '/review',
    );
    expect(storedEvents()).toEqual([]);
    // The sent card does not come back: the answer was carried into the snapshot.
    expect(screen.getByText('Frente fictícia 2')).toBeInTheDocument();
    expect(screen.queryByText('Frente fictícia 1')).not.toBeInTheDocument();
    expect(screen.getByText('Aprendendo 0 · Para revisar 1 · Novos 0')).toBeInTheDocument();
  });

  it('asks to sign in again and keeps the reviews on a 401', async () => {
    await open(2);
    await reveal();
    await rate('Bom');
    await screen.findByText('1 revisão aguardando envio');
    fetcher.mockResolvedValue(Response.json({ error: 'unauthenticated' }, { status: 401 }));

    await userEvent.click(screen.getByRole('button', { name: 'Enviar agora' }));

    expect(await screen.findByText('Entre de novo para enviar as revisões.')).toBeInTheDocument();
    expect(storedEvents()).toHaveLength(1);
  });
});
