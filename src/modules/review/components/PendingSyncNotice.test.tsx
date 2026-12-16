import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PendingSyncNotice } from './PendingSyncNotice';

describe('PendingSyncNotice (CA-12, CA-15)', () => {
  it('is an empty live region with nothing to say', () => {
    render(<PendingSyncNotice count={0} sending={false} onSend={vi.fn()} messages={[]} />);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the count and sends on demand', async () => {
    const onSend = vi.fn();
    render(<PendingSyncNotice count={3} sending={false} onSend={onSend} messages={['Aviso.']} />);

    expect(screen.getByRole('status')).toHaveTextContent('3 revisões aguardando envio');
    expect(screen.getByRole('status')).toHaveTextContent('Aviso.');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar agora' }));
    expect(onSend).toHaveBeenCalledOnce();
  });

  it('blocks a second send while one is running', () => {
    render(<PendingSyncNotice count={1} sending onSend={vi.fn()} messages={[]} />);

    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeDisabled();
  });
});
