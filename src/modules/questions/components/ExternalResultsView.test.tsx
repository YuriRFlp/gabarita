import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { asServerAction, serverFormActions } from '#factories/server-action';
import { INITIAL_FORM_STATE } from '../actions/form-state';
import type { ExternalResultAction } from './ExternalResultForm';
import { externalEntry, externalResults } from './external-results-fixtures';
import { ExternalResultsView } from './ExternalResultsView';

function renderView(props: Partial<Parameters<typeof ExternalResultsView>[0]> = {}) {
  return render(
    <ExternalResultsView
      result={{ ok: true, value: externalResults() }}
      recordAction={vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE)}
      deleteAction={vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE)}
      retryHref="/questions/external?topic=bd"
      {...props}
    />,
  );
}

describe('ExternalResultsView — CA-58, CA-59, CA-60', () => {
  it('shows title, volume summary, form and entries', () => {
    renderView({
      result: { ok: true, value: externalResults({ results: [externalEntry()] }) },
    });

    expect(screen.getByRole('heading', { level: 1, name: 'Resultados externos' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Volume de questões' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Lançar resultado' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Lançamentos recentes' })).toBeVisible();
    expect(screen.getByText('24 questões')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar resultado' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Tabela de lançamentos' })).getByRole('rowheader'),
    ).toHaveTextContent('Banco de dados');
  });

  it('shows the empty state without a table when there are no entries', () => {
    renderView();

    expect(screen.getByText('Nenhum resultado externo lançado')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the success notice when there is a notice', () => {
    renderView({
      result: {
        ok: true,
        value: externalResults({ notice: 'Resultado registrado: 20 questões de Banco de dados' }),
      },
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Resultado registrado: 20 questões de Banco de dados',
    );
  });

  it('shows no success notice without a notice', () => {
    renderView();

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the delete confirmation only with confirmDelete', () => {
    const { rerender } = renderView();
    expect(screen.queryByRole('button', { name: 'Excluir lançamento' })).not.toBeInTheDocument();

    rerender(
      <ExternalResultsView
        result={{ ok: true, value: externalResults({ confirmDelete: externalEntry() }) }}
        recordAction={vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE)}
        deleteAction={vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE)}
        retryHref="/questions/external"
      />,
    );

    expect(screen.getByRole('button', { name: 'Excluir lançamento' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute(
      'href',
      '/questions/external',
    );
  });

  it('shows the error and "Tentar de novo" when loading fails', () => {
    renderView({ result: { ok: false } });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar os resultados externos',
    );
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/questions/external?topic=bd',
    );
    expect(screen.queryByRole('button', { name: 'Registrar resultado' })).not.toBeInTheDocument();
  });

  it('uses defaults.topicId as the form topic', () => {
    renderView({
      result: {
        ok: true,
        value: externalResults({ defaults: { topicId: 'bd', answeredOn: '2026-03-10' } }),
      },
    });

    expect(screen.getByLabelText('Assunto')).toHaveValue('bd');
  });
});

describe('ExternalResultsView — CA-60, entry not found', () => {
  it('shows an error notice "Lançamento não encontrado" when confirmNotFound is true', () => {
    renderView({ result: { ok: true, value: externalResults({ confirmNotFound: true }) } });

    expect(screen.getByRole('alert')).toHaveTextContent('Lançamento não encontrado');
    expect(screen.queryByRole('button', { name: 'Excluir lançamento' })).not.toBeInTheDocument();
  });

  it('shows no "not found" notice when confirmNotFound is false', () => {
    renderView();

    expect(screen.queryByText('Lançamento não encontrado')).not.toBeInTheDocument();
  });
});

describe('§ 5.4 — without JavaScript', () => {
  it('renders the record and delete forms on the server as posts, not as javascript: URLs', () => {
    const actions = serverFormActions(
      <ExternalResultsView
        result={{ ok: true, value: externalResults({ confirmDelete: externalEntry() }) }}
        recordAction={asServerAction(vi.fn<ExternalResultAction>())}
        deleteAction={asServerAction(vi.fn<ExternalResultAction>())}
        retryHref="/questions/external"
      />,
    );

    expect(actions).toHaveLength(2);
    for (const action of actions) expect(action).not.toMatch(/^javascript:/);
  });
});
