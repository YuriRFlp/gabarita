import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Shell } from '@/shared/ui';
import { LogoutButton, type LeaveCheck, type LeaveWarning } from './LogoutButton';

const { order, logout, clearOfflineData, endSession, navigateTo } = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    order: calls,
    logout: vi.fn(async () => undefined),
    clearOfflineData: vi.fn(async () => void calls.push('clear')),
    endSession: vi.fn(async (): Promise<'ended' | 'offline' | 'failed'> => {
      calls.push('endSession');
      return 'ended';
    }),
    navigateTo: vi.fn((path: string) => void calls.push(`navigate ${path}`)),
  };
});

vi.mock('../actions/logout', () => ({ logout }));
vi.mock('@/shared/utils/offline-storage', () => ({ clearOfflineData }));
vi.mock('./end-session', () => ({ endSession, navigateTo }));

const LEFT = ['endSession', 'clear', 'navigate /login'];

beforeEach(() => {
  order.length = 0;
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const warning: LeaveWarning = {
  title: 'Sair sem enviar as revisões?',
  description: '2 revisões feitas neste aparelho ainda não foram enviadas.',
  confirmLabel: 'Sair e apagar',
  cancelLabel: 'Cancelar',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

async function openWarning() {
  const beforeLeave = vi.fn<LeaveCheck>(async () => warning);
  render(<LogoutButton beforeLeave={beforeLeave} />);
  await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
  const dialog = await screen.findByRole('dialog', { name: warning.title });
  return { beforeLeave, dialog };
}

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
}

describe('LogoutButton (SPEC-021 CA-16, CA-34)', () => {
  it('ends the session on the server, then clears the offline data and goes to login', async () => {
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(order).toEqual(LEFT);
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
  });

  it('shows "Saindo…", disabled and aria-busy, while the server answers (§ 11.5)', async () => {
    const answer = deferred<'ended' | 'offline' | 'failed'>();
    endSession.mockImplementationOnce(() => answer.promise);
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    const button = await screen.findByRole('button', { name: 'Saindo…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(clearOfflineData).not.toHaveBeenCalled();
    await act(async () => answer.resolve('ended'));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/login'));
  });

  it('still goes to login when the cleanup fails, and logs the error (CA-34)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    clearOfflineData.mockRejectedValueOnce(new Error('quota'));
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/login'));
    expect(error).toHaveBeenCalled();
  });

  it('keeps the Server Action on the form for browsers without JavaScript (CA-38)', () => {
    render(<LogoutButton />);
    const form = screen.getByRole('button', { name: 'Sair' }).closest('form')!;
    expect(form).toHaveAttribute('action');
  });
});

describe('LogoutButton without a connection (SPEC-021 § 11)', () => {
  it('refuses to leave while offline: no request, no dialog, nothing erased (CA-31)', async () => {
    goOffline();
    const beforeLeave = vi.fn<LeaveCheck>(async () => warning);
    render(<LogoutButton beforeLeave={beforeLeave} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho.',
    );
    expect(beforeLeave).not.toHaveBeenCalled();
    expect(endSession).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeEnabled();
  });

  it.each([
    [
      'offline',
      'the server cannot be reached (CA-32)',
      'Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho.',
    ],
    [
      'failed',
      'the server does not confirm in time or answers an error (CA-33)',
      'Não foi possível confirmar a saída. Tente de novo; nada foi apagado deste aparelho.',
    ],
  ] as const)('erases nothing when %s: %s', async (result, _case, message) => {
    endSession.mockImplementationOnce(async () => result);
    render(<LogoutButton beforeLeave={async () => null} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeEnabled();
  });

  it('closes the confirmation and erases nothing when "Sair e apagar" fails (CA-35)', async () => {
    endSession.mockImplementationOnce(async () => 'failed');
    await openWarning();

    await userEvent.click(screen.getByRole('button', { name: 'Sair e apagar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível confirmar a saída.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('reopens the mobile menu so the notice is seen when it takes the focus (§ 11.5)', async () => {
    const answer = deferred<'ended' | 'offline' | 'failed'>();
    endSession.mockImplementationOnce(() => answer.promise);
    render(
      <Shell logo="Gabarita" navigation={[]} currentPath="/" actions={<LogoutButton />}>
        <h1>Início</h1>
      </Shell>,
    );
    const menuButton = screen.getByRole('button', { name: 'Menu' });
    await userEvent.click(menuButton);
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await userEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    await act(async () => answer.resolve('offline'));

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  });

  it('sends a single logout request for repeated submits while leaving (CA-36)', async () => {
    const answer = deferred<'ended' | 'offline' | 'failed'>();
    endSession.mockImplementationOnce(() => answer.promise);
    render(<LogoutButton />);
    const form = screen.getByRole('button', { name: 'Sair' }).closest('form')!;

    fireEvent.submit(form);
    fireEvent.submit(form);
    await screen.findByRole('button', { name: 'Saindo…' });
    fireEvent.submit(form);
    await act(async () => answer.resolve('ended'));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
  });

  it('hides the notice on the next "Sair" and starts over (CA-36)', async () => {
    endSession.mockImplementationOnce(async () => 'failed');
    const beforeLeave = vi.fn<LeaveCheck>(async () => null);
    render(<LogoutButton beforeLeave={beforeLeave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await screen.findByRole('alert');

    const answer = deferred<'ended' | 'offline' | 'failed'>();
    endSession.mockImplementationOnce(() => answer.promise);
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(beforeLeave).toHaveBeenCalledTimes(2);
    await act(async () => answer.resolve('ended'));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
  });

  it('shows the offline notice again when "Sair" is tapped again while still offline', async () => {
    goOffline();
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    const first = await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    const second = await screen.findByRole('alert');
    expect(second).not.toBe(first);
    expect(endSession).not.toHaveBeenCalled();
  });
});

describe('LogoutButton with a check before leaving (SPEC-021 § 10)', () => {
  it('leaves at once when nothing would be lost, never showing the busy label (CA-20)', async () => {
    const beforeLeave = vi.fn<LeaveCheck>(async () => null);
    render(<LogoutButton beforeLeave={beforeLeave} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(order).toEqual(LEFT);
    expect(screen.queryByRole('button', { name: 'Enviando revisões…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the busy label, disabled and aria-busy, while the check sends (CA-21)', async () => {
    const check = deferred<LeaveWarning | null>();
    render(
      <LogoutButton
        beforeLeave={({ busy }) => {
          busy('Enviando revisões…');
          return check.promise;
        }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    const button = await screen.findByRole('button', { name: 'Enviando revisões…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(endSession).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();

    await act(async () => check.resolve(null));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(order).toEqual(LEFT);
  });

  it('disables "Sair" with aria-busy even when the check is quick (§ 10.5)', async () => {
    const check = deferred<LeaveWarning | null>();
    render(<LogoutButton beforeLeave={() => check.promise} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    const button = screen.getByRole('button', { name: 'Sair' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await act(async () => check.resolve(null));
  });

  it('asks before leaving when something would be lost, with cancel focused (CA-22)', async () => {
    const { dialog } = await openWarning();

    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(warning.description);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeDisabled();
    expect(endSession).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();
  });

  it('cancels: closes, gives the focus back to "Sair" and keeps everything (CA-26)', async () => {
    const { beforeLeave } = await openWarning();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const signOut = screen.getByRole('button', { name: 'Sair' });
    await waitFor(() => expect(signOut).toHaveFocus());
    expect(signOut).toBeEnabled();
    expect(endSession).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();

    await userEvent.click(signOut);
    await screen.findByRole('dialog');
    expect(beforeLeave).toHaveBeenCalledTimes(2);
  });

  it('reopens the mobile menu closed during the send, so the focus lands on a visible "Sair" (CA-26)', async () => {
    const check = deferred<LeaveWarning | null>();
    render(
      <Shell
        logo="Gabarita"
        navigation={[]}
        currentPath="/"
        actions={<LogoutButton beforeLeave={() => check.promise} />}
      >
        <h1>Início</h1>
      </Shell>,
    );
    const menuButton = screen.getByRole('button', { name: 'Menu' });
    await userEvent.click(menuButton);
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await userEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    await act(async () => check.resolve(warning));
    expect(screen.getByRole('dialog').parentElement).toBe(document.body);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sair' })).toHaveFocus());
  });

  it('cancels on Esc as well (CA-26)', async () => {
    const { dialog } = await openWarning();

    fireEvent(dialog, new Event('cancel', { cancelable: true }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sair' })).toHaveFocus());
    expect(endSession).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();
  });

  it('on "Sair e apagar", ends the session, then clears, once each (CA-26, CA-27, CA-34)', async () => {
    await openWarning();
    const confirm = screen.getByRole('button', { name: 'Sair e apagar' });

    await userEvent.dblClick(confirm);

    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(order).toEqual(LEFT);
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
  });

  it('runs one check, one confirmation and one sign-out for repeated submits (CA-27)', async () => {
    const check = deferred<LeaveWarning | null>();
    const beforeLeave = vi.fn<LeaveCheck>(() => check.promise);
    render(<LogoutButton beforeLeave={beforeLeave} />);
    const form = screen.getByRole('button', { name: 'Sair' }).closest('form')!;

    fireEvent.submit(form);
    fireEvent.submit(form);
    await act(async () => check.resolve(warning));
    fireEvent.submit(form);

    expect(beforeLeave).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Sair e apagar' }));
    fireEvent.submit(form);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    fireEvent.submit(form);
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it('still ends the session when the check rejects, and logs the error (CA-28)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<LogoutButton beforeLeave={async () => Promise.reject(new Error('broken'))} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(order).toEqual(LEFT);
    expect(error).toHaveBeenCalled();
  });
});
