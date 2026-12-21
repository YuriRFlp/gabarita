import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { questionBank } from './bank-fixtures';
import { QuestionBankView } from './QuestionBankView';

function renderView(result: Parameters<typeof QuestionBankView>[0]['result']) {
  return render(<QuestionBankView result={result} />);
}

describe('QuestionBankView — CA-40, CA-41, CA-42, CA-58, CA-64', () => {
  it('shows the title and "N questões · M provas" in the header', () => {
    renderView({ ok: true, value: questionBank() });

    expect(screen.getByRole('heading', { level: 1, name: 'Banco de questões' })).toBeVisible();
    expect(screen.getByText('120 questões · 2 provas')).toBeInTheDocument();
  });

  it('uses the singular for one question and one paper', () => {
    renderView({
      ok: true,
      value: questionBank({
        totals: { eligibleQuestions: 1, storedQuestions: 1, papers: 1 },
      }),
    });

    expect(screen.getByText('1 questão · 1 prova')).toBeInTheDocument();
  });

  it('links to the external results and to the export', () => {
    renderView({ ok: true, value: questionBank() });

    expect(screen.getByRole('link', { name: 'Lançar resultado externo' })).toHaveAttribute(
      'href',
      '/questions/external',
    );
    expect(screen.getByRole('link', { name: 'Exportar' })).toHaveAttribute(
      'href',
      '/questions/export',
    );
  });

  it('has the primary "Praticar" link to the practice page', () => {
    renderView({ ok: true, value: questionBank() });

    const link = screen.getByRole('link', { name: 'Praticar' });
    expect(link).toHaveAttribute('href', '/questions/practice');
    expect(link).toHaveClass('gb-button--primary');
  });

  it('links to the tutor only when the page passes its address (SPEC-018 CA-13)', () => {
    const result = { ok: true as const, value: questionBank() };
    const { rerender } = render(<QuestionBankView result={result} />);
    expect(screen.queryByRole('link', { name: 'Tutor de erros' })).not.toBeInTheDocument();

    rerender(<QuestionBankView result={result} tutorHref="/questions/tutor" />);
    expect(screen.getByRole('link', { name: 'Tutor de erros' })).toHaveAttribute(
      'href',
      '/questions/tutor',
    );
  });

  it('explains the missing coverage and draws no table or gap message without active exam boards', () => {
    const base = questionBank();
    renderView({
      ok: true,
      value: questionBank({
        coverage: { ...base.coverage, examBoards: [], rows: [], gaps: [] },
      }),
    });

    expect(
      screen.getByText('Sem concurso ativo com peso: a cobertura aparece quando houver.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Tabela de cobertura por assunto e banca' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma lacuna/)).not.toBeInTheDocument();
  });

  it('shows the coverage, gaps and papers sections', () => {
    renderView({ ok: true, value: questionBank() });

    expect(screen.getByRole('heading', { name: 'Volume de questões' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Cobertura' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Lacunas prioritárias' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Provas carregadas' })).toBeVisible();
    expect(
      screen.getByRole('region', { name: 'Tabela de cobertura por assunto e banca' }),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: 'Tabela de provas' })).toBeVisible();
  });

  it('shows the target warning when present', () => {
    renderView({
      ok: true,
      value: questionBank({ warning: 'Meta inválida; usando 30.' }),
    });

    expect(screen.getByText('Meta inválida; usando 30.')).toBeInTheDocument();
  });

  it('shows no warning without one', () => {
    renderView({ ok: true, value: questionBank() });

    expect(screen.queryByText('Meta inválida; usando 30.')).not.toBeInTheDocument();
  });

  it('has no import, generate or review actions (Amendment 3)', () => {
    renderView({ ok: true, value: questionBank() });

    expect(screen.queryByRole('link', { name: /importar|gerar|revisar/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /importar|gerar|revisar/i }),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state without an import button when the bank is empty', () => {
    renderView({
      ok: true,
      value: questionBank({
        totals: { eligibleQuestions: 0, storedQuestions: 0, papers: 0 },
      }),
    });

    expect(screen.getByText('O banco ainda está vazio')).toBeInTheDocument();
    expect(screen.getByText('As provas são carregadas pelo script de carga.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /importar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('is not empty when stored questions exist but none is eligible', () => {
    renderView({
      ok: true,
      value: questionBank({
        totals: { eligibleQuestions: 0, storedQuestions: 5, papers: 1 },
      }),
    });

    expect(screen.queryByText('O banco ainda está vazio')).not.toBeInTheDocument();
    expect(screen.getByText('0 questões · 1 prova')).toBeInTheDocument();
  });

  it('shows an error notice with a retry link when reading fails', () => {
    renderView({ ok: false });

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar o banco');
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/questions',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
