import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TutoringFormState } from '../actions/form-state';
import type { TutoringSelection as Selection } from '../actions/get-tutoring-selection';
import { idle, readySelection } from './tutoring-fixtures';
import { TutoringSelection } from './TutoringSelection';

const renderView = (value: Selection, action = idle) =>
  render(<TutoringSelection result={{ ok: true, value }} startAction={action} />);

describe('TutoringSelection', () => {
  it('lists the candidates with outcome in text, topic, Brasília date and ?q= checked (CA-22, CA-23)', () => {
    renderView(readySelection());

    expect(screen.getByRole('heading', { level: 1, name: 'Tutor de erros' })).toBeInTheDocument();
    const first = screen.getByRole('checkbox', { name: 'Enunciado fictício sobre índices' });
    expect(first).toBeChecked();
    expect(first).toHaveAccessibleDescription('Errou Banco de dados · 10/03/2027');
    const second = screen.getByRole('checkbox', { name: 'Enunciado fictício sobre riscos' });
    expect(second).not.toBeChecked();
    expect(second).toHaveAccessibleDescription('Acertou no chute Segurança · 09/03/2027');
    expect(screen.getByText('1 de 10 escolhidas')).toHaveAttribute('aria-live', 'polite');
  });

  it('counts the chosen questions and says when the limit is passed', async () => {
    renderView(readySelection({ maxQuestions: 1 }));

    await userEvent.click(screen.getByRole('checkbox', { name: /riscos/ }));

    expect(screen.getByText('2 de 1 escolhidas. Escolha até 1 questões.')).toBeInTheDocument();
  });

  it('posts the chosen ids and keeps the marks after an error', async () => {
    const action = vi.fn(
      async (_previous: TutoringFormState, data: FormData): Promise<TutoringFormState> => ({
        status: 'error',
        message: `Falhou com ${data.getAll('question').join(',')}`,
      }),
    );
    renderView(readySelection(), action);

    await userEvent.click(screen.getByRole('checkbox', { name: /riscos/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Falhou com q1,q2');
    expect(screen.getByRole('checkbox', { name: /riscos/ })).toBeChecked();
    expect(screen.getByText('2 de 10 escolhidas')).toBeInTheDocument();
  });

  it('shows the empty state, the explained question and the lists', () => {
    renderView(
      readySelection({
        candidates: [],
        explained: {
          questionId: 'q9',
          importedAt: new Date('2027-03-01T12:00:00Z'),
          href: '/questions/tutor/r9',
        },
        openRequests: [
          { id: 'r1', href: '/questions/tutor/r1', createdAt: new Date('2027-03-10T15:00:00Z') },
        ],
        imported: [
          {
            id: 'r2',
            href: '/questions/tutor/r2',
            createdAt: new Date('2027-03-09T15:00:00Z'),
            importedAt: new Date('2027-03-09T16:00:00Z'),
            questionCount: 1,
          },
        ],
      }),
    );

    expect(screen.getByText('Nada para explicar nos últimos 30 dias')).toBeInTheDocument();
    expect(screen.getByText('Esta questão já foi explicada em 01/03/2027.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver a tutoria' })).toHaveAttribute(
      'href',
      '/questions/tutor/r9',
    );
    expect(screen.getByRole('link', { name: 'Pacote de 10/03/2027 às 12:00' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tutoria de 09/03/2027 às 13:00' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 questão')).toBeInTheDocument();
  });

  it('has no form when the AI is off (CA-13)', () => {
    renderView({
      kind: 'unavailable',
      message: 'A IA está desligada. O tutor de erros não está disponível.',
    });

    expect(screen.getByText(/A IA está desligada/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('reports a failed read', () => {
    render(<TutoringSelection result={{ ok: false }} startAction={idle} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar suas respostas.',
    );
  });
});
