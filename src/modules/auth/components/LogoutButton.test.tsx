import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogoutButton } from './LogoutButton';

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
