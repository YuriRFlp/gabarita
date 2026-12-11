import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { paperDetail, paperQuestion } from './bank-fixtures';
import { PaperDetailView } from './PaperDetailView';

function renderView(
  result: Parameters<typeof PaperDetailView>[0]['result'] = { ok: true, value: paperDetail() },
) {
  return render(<PaperDetailView result={result} retryHref="/questions/papers/p-1" />);
}

describe('PaperDetailView — CA-67 (read only, Amendment 3)', () => {
  it('shows "board · agency · year" and the position in the header', () => {
    renderView();

    expect(screen.getByRole('heading', { level: 1, name: 'FCC · TRT-99 · 2024' })).toBeVisible();
    expect(screen.getByText('Analista Judiciário - TI')).toBeInTheDocument();
  });

  it('shows the final answer key as "Definitivo"', () => {
    renderView();

    expect(screen.getByText('Definitivo')).toBeInTheDocument();
    expect(screen.queryByText('Preliminar')).not.toBeInTheDocument();
  });

  it('shows the preliminary answer key as "Preliminar"', () => {
    const base = paperDetail();
    renderView({
      ok: true,
      value: paperDetail({ paper: { ...base.paper, answerKeyStatus: 'preliminary' } }),
    });

    expect(screen.getByText('Preliminar')).toBeInTheDocument();
    expect(screen.queryByText('Definitivo')).not.toBeInTheDocument();
  });

  it('shows the informative notice about the preliminary answer key only when it is preliminary', () => {
    const base = paperDetail();
    const { unmount } = renderView({
      ok: true,
      value: paperDetail({ paper: { ...base.paper, answerKeyStatus: 'preliminary' } }),
    });

    expect(
      screen.getByText('O gabarito desta prova é preliminar: pode mudar após os recursos.'),
    ).toBeVisible();
    unmount();

    renderView();
    expect(screen.queryByText(/gabarito desta prova é preliminar/)).not.toBeInTheDocument();
  });

  it('shows the totals and the agency kind', () => {
    renderView();

    const facts = (term: string) => screen.getByText(term).nextElementSibling;
    expect(facts('Questões')).toHaveTextContent('60');
    expect(facts('Anuladas')).toHaveTextContent('2');
    expect(facts('Desatualizadas')).toHaveTextContent('1');
    expect(facts('Tipo do órgão')).toHaveTextContent('Tribunal');
    expect(facts('Carregada em')).toHaveTextContent('09/03/2026');
  });

  it('lists the questions in order with number and excerpt', () => {
    renderView({
      ok: true,
      value: paperDetail({
        questions: [
          paperQuestion({ id: 'q-1', number: 1, excerpt: 'Primeiro trecho' }),
          paperQuestion({ id: 'q-2', number: 2, excerpt: 'Segundo trecho' }),
        ],
      }),
    });

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('1Primeiro trecho');
    expect(items[1]).toHaveTextContent('2Segundo trecho');
  });

  it('shows a dash when the question has no number', () => {
    renderView({
      ok: true,
      value: paperDetail({ questions: [paperQuestion({ number: null })] }),
    });

    expect(screen.getByRole('listitem')).toHaveTextContent('—');
  });

  it('marks an annulled question as "Anulada"', () => {
    renderView({
      ok: true,
      value: paperDetail({ questions: [paperQuestion({ annulled: true })] }),
    });

    expect(within(screen.getByRole('listitem')).getByText('Anulada')).toBeInTheDocument();
  });

  it('shows no marks on a regular question', () => {
    renderView();

    const item = screen.getByRole('listitem');
    expect(within(item).queryByText('Anulada')).not.toBeInTheDocument();
    expect(within(item).queryByText(/Desatualizada:/)).not.toBeInTheDocument();
  });

  it('shows the outdated mark with reason, replacement and date', () => {
    renderView({
      ok: true,
      value: paperDetail({
        questions: [
          paperQuestion({
            outdated: {
              reason: 'Norma revogada',
              replacedBy: 'Norma Fictícia 2',
              markedAt: new Date('2026-04-02T15:00:00Z'),
            },
          }),
        ],
      }),
    });

    expect(
      screen.getByText(
        'Desatualizada: Norma revogada · substituída por Norma Fictícia 2 · marcada em 02/04/2026',
      ),
    ).toBeInTheDocument();
  });

  it('has no buttons or links to mark or unmark', () => {
    renderView({
      ok: true,
      value: paperDetail({
        questions: [
          paperQuestion({
            outdated: { reason: 'x', replacedBy: 'y', markedAt: new Date('2026-04-02T15:00:00Z') },
          }),
        ],
      }),
    });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /marcar|desmarcar/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('links back to the question bank', () => {
    renderView();

    expect(screen.getByRole('link', { name: 'Voltar ao banco de questões' })).toHaveAttribute(
      'href',
      '/questions',
    );
  });

  it('shows an error notice with a retry link when reading fails', () => {
    renderView({ ok: false });

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a prova');
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/questions/papers/p-1',
    );
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
