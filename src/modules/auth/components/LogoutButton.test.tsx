import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Shell } from '@/shared/ui';
import { LogoutButton, type LeaveCheck, type LeaveWarning } from './LogoutButton';

const { order, logout, clearOfflineData } = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    order: calls,
    logout: vi.fn(async () => void calls.push('logout')),
    clearOfflineData: vi.fn(async () => void calls.push('clear')),
  };
});

vi.mock('../actions/logout', () => ({ logout }));
vi.mock('@/shared/utils/offline-storage', () => ({ clearOfflineData }));

beforeEach(() => {
  order.length = 0;
  vi.clearAllMocks();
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

describe('LogoutButton (SPEC-021 CA-16)', () => {
  it('clears the offline data before ending the session, once', async () => {
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['clear', 'logout']);
  });

  it('still signs out when the cleanup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    clearOfflineData.mockRejectedValueOnce(new Error('quota'));
    render(<LogoutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });
});

describe('LogoutButton with a check before leaving (SPEC-021 § 10)', () => {
  it('leaves at once when nothing would be lost, never showing the busy label (CA-20)', async () => {
    const beforeLeave = vi.fn<LeaveCheck>(async () => null);
    render(<LogoutButton beforeLeave={beforeLeave} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['clear', 'logout']);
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
    expect(clearOfflineData).not.toHaveBeenCalled();

    await act(async () => check.resolve(null));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['clear', 'logout']);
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
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it('cancels: closes, gives the focus back to "Sair" and keeps everything (CA-26)', async () => {
    const { beforeLeave } = await openWarning();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const signOut = screen.getByRole('button', { name: 'Sair' });
    await waitFor(() => expect(signOut).toHaveFocus());
    expect(signOut).toBeEnabled();
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();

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
    expect(clearOfflineData).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it('on "Sair e apagar", clears then signs out, once each (CA-26, CA-27)', async () => {
    await openWarning();
    const confirm = screen.getByRole('button', { name: 'Sair e apagar' });

    await userEvent.dblClick(confirm);

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['clear', 'logout']);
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
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    fireEvent.submit(form);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('still signs out when the check rejects, and logs the error (CA-28)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<LogoutButton beforeLeave={async () => Promise.reject(new Error('broken'))} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['clear', 'logout']);
    expect(error).toHaveBeenCalled();
  });
});
