import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PREVIEW } from './tutoring-fixtures';
import { TutoringPreview } from './TutoringPreview';

const renderPreview = (action = vi.fn()) =>
  render(<TutoringPreview requestId="r1" preview={PREVIEW} action={action} pending={false} />);

describe('TutoringPreview', () => {
  it('opens only the first question and names each verdict in text (CA-19)', () => {
    const { container } = renderPreview();

    const [first, second] = container.querySelectorAll('details');
    expect(first).toHaveAttribute('open');
    expect(second).not.toHaveAttribute('open');
    expect(screen.getByText('A: Errada')).toBeInTheDocument();
    expect(screen.getByText('B: Correta')).toBeInTheDocument();
    expect(screen.getByText('Gabarito: Errado')).toBeInTheDocument();
    expect(screen.getByText('O item troca a ordem.')).toBeInTheDocument();
    expect(screen.getByText('Fonte não confirmada')).toBeInTheDocument();
    expect(screen.getByText('A IA não indicou fonte')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('starts with every card marked and counts the marked ones (CA-19)', async () => {
    renderPreview();

    const card = screen.getByRole('checkbox', { name: 'Frente um' });
    expect(card).toBeChecked();
    expect(card).toHaveAccessibleDescription('Verso um (Fonte não confirmada)');
    expect(screen.getByRole('button', { name: 'Importar 2 cartões' })).toBeInTheDocument();

    await userEvent.click(card);

    expect(screen.getByRole('button', { name: 'Importar 1 cartão' })).toBeInTheDocument();
  });

  it('posts the request id and the marked cards', async () => {
    const action = vi.fn();
    renderPreview(action);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Frente um' }));
    await userEvent.click(screen.getByRole('button', { name: 'Importar 1 cartão' }));

    const data = action.mock.calls[0]?.[0] as FormData;
    expect(data.get('requestId')).toBe('r1');
    expect(data.getAll('card')).toEqual(['q1:2']);
  });

  it('suggests outdated with the snippet to copy and no link to mark (CA-20)', async () => {
    const user = userEvent.setup();
    renderPreview();

    expect(
      screen.getByText('Possivelmente desatualizada: Norma revogada · substituída por Norma nova'),
    ).toBeInTheDocument();
    expect(screen.getByText('Nenhum cartão será criado para esta questão')).toBeInTheDocument();

    await user.click(screen.getByText('Questão 2'));
    await user.click(screen.getByRole('button', { name: 'Copiar para o arquivo da prova' }));

    expect(await navigator.clipboard.readText()).toBe('{"source_key":"prova-ficticia"}');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
