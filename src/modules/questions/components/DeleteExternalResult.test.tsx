import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formError, INITIAL_FORM_STATE } from '../actions/form-state';
import { DeleteExternalResult } from './DeleteExternalResult';
import { externalEntry } from './external-results-fixtures';
import type { ExternalResultAction } from './ExternalResultForm';

const idle = () => vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE);

describe('DeleteExternalResult — CA-60', () => {
  it('asks about the entry and warns that the domain will be recalculated', () => {
    render(<DeleteExternalResult entry={externalEntry()} action={idle()} />);

    expect(
      screen.getByText(/Excluir o lançamento de 09\/03\/2026: 20 questões de Banco de dados\?/),
    ).toBeInTheDocument();
    expect(screen.getByText(/O domínio do assunto será recalculado/)).toBeInTheDocument();
  });

  it('uses the singular with 1 question', () => {
    render(<DeleteExternalResult entry={externalEntry({ questionCount: 1 })} action={idle()} />);

    expect(screen.getByText(/: 1 questão de Banco de dados\?/)).toBeInTheDocument();
  });

  it('is a titled section "Excluir lançamento"', () => {
    render(<DeleteExternalResult entry={externalEntry()} action={idle()} />);

    expect(screen.getByRole('heading', { name: 'Excluir lançamento' })).toBeVisible();
  });

  it('moves the focus to the confirmation notice on mount', () => {
    render(<DeleteExternalResult entry={externalEntry()} action={idle()} />);

    expect(screen.getByText(/Excluir o lançamento de/).closest('[tabindex="-1"]')).toHaveFocus();
  });

  it('sends the id in a hidden field', async () => {
    const user = userEvent.setup();
    const action = idle();
    const { container } = render(
      <DeleteExternalResult entry={externalEntry({ id: 'r-42' })} action={action} />,
    );

    expect(container.querySelector('input[type="hidden"][name="id"]')).toHaveValue('r-42');
    await user.click(screen.getByRole('button', { name: 'Excluir lançamento' }));

    expect(action.mock.calls[0]![1].get('id')).toBe('r-42');
  });

  it('offers "Cancelar" back to the list', () => {
    render(<DeleteExternalResult entry={externalEntry()} action={idle()} />);

    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute(
      'href',
      '/questions/external',
    );
  });

  it('shows the action error as role="alert" and moves the focus to it', async () => {
    const user = userEvent.setup();
    const action = vi.fn<ExternalResultAction>(async () => formError('Não foi possível excluir'));
    render(<DeleteExternalResult entry={externalEntry()} action={action} />);

    await user.click(screen.getByRole('button', { name: 'Excluir lançamento' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível excluir');
    await waitFor(() => expect(alert).toHaveFocus());
  });
});
