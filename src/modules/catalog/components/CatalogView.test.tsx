import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeCatalogExam, makeCourtEntry, makeCourtWithoutExam } from '#factories/catalog';
import type { CatalogListing } from '../actions/get-catalog';
import type { CatalogCourtEntry, CatalogFilters } from '../domain';
import { CatalogView } from './CatalogView';

const TOTALS = { courts: 27, exams: 31, positions: 40 };

function renderCatalog(
  entries: ReadonlyArray<CatalogCourtEntry>,
  { filters = {}, totals = TOTALS }: { filters?: CatalogFilters; totals?: typeof TOTALS } = {},
) {
  const value: CatalogListing = { entries, totals };
  return render(<CatalogView result={{ ok: true, value }} filters={filters} />);
}

const card = (name: RegExp) => {
  const article = screen.getByRole('link', { name }).closest('article');
  if (!article) throw new Error(`no card for ${name}`);
  return article;
};

describe('SPEC-008 CA-15 — the list of courts', () => {
  it('shows one h1 and the totals of the whole catalog', () => {
    renderCatalog([makeCourtEntry()]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Catálogo');
    expect(screen.getByText('27 tribunais · 31 concursos · 40 cargos')).toBeInTheDocument();
    expect(screen.getByText('Mostrando 1 de 27 tribunais')).toHaveAttribute('aria-live', 'polite');
  });

  it('groups the courts by branch, leaving out the branches without courts', () => {
    renderCatalog([makeCourtEntry(), makeCourtWithoutExam()]);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Justiça do Trabalho', 'Justiça Estadual']);
    const labor = screen.getByRole('region', { name: 'Justiça do Trabalho' });
    expect(within(labor).getByRole('link')).toHaveAttribute('href', '/catalog/trt3');
  });

  it('shows the seat, the newest exam as icon and text, and its number of positions', () => {
    renderCatalog([makeCourtEntry()]);
    const court = card(/TRT-3 Tribunal Regional do Trabalho da 3ª Região/);
    expect(court).toHaveTextContent('MG');
    expect(within(court).getByText('Previsto').querySelector('svg')).not.toBeNull();
    expect(court).toHaveTextContent('1 cargo');
    expect(court).not.toHaveTextContent('Resultado publicado');
  });

  it('adds the year to the status when the exam has one', () => {
    renderCatalog([makeCourtEntry({ exams: [makeCatalogExam()] })]);
    expect(screen.getByText('Resultado publicado (2022)')).toBeInTheDocument();
  });
});

describe('SPEC-008 CA-16 — a court without exam', () => {
  it('says that no IT notice is known and when that was checked', () => {
    renderCatalog([makeCourtWithoutExam()]);
    const court = card(/TJAC/);
    expect(court).toHaveTextContent('Sem edital de TI conhecido');
    expect(court).toHaveTextContent('Conferido em 02/12/2026');
    expect(court).not.toHaveTextContent('cargo');
  });
});

describe('SPEC-008 CA-17 — filters', () => {
  it('is a GET form with the current choices', () => {
    renderCatalog([makeCourtEntry()], { filters: { branch: 'labor', state: 'MG' } });
    const form = screen.getByRole('form', { name: 'Filtros do catálogo' });
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/catalog');
    expect(screen.getByLabelText('Ramo')).toHaveValue('labor');
    expect(screen.getByLabelText('UF')).toHaveValue('MG');
    expect(screen.getByLabelText('Nível')).toHaveValue('');
    expect(screen.getByLabelText('Situação')).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Limpar filtros' })).toHaveAttribute(
      'href',
      '/catalog',
    );
  });

  it('resets the fields when the filters are cleared by the link', () => {
    const value: CatalogListing = { entries: [makeCourtEntry()], totals: TOTALS };
    const { rerender } = render(
      <CatalogView result={{ ok: true, value }} filters={{ branch: 'labor' }} />,
    );
    rerender(<CatalogView result={{ ok: true, value }} filters={{}} />);
    expect(screen.getByLabelText('Ramo')).toHaveValue('');
    expect(screen.queryByRole('link', { name: 'Limpar filtros' })).not.toBeInTheDocument();
  });

  it('shows the exam that has the chosen status, not the newest one', () => {
    renderCatalog([makeCourtEntry()], { filters: { status: 'result_published' } });
    const court = card(/TRT-3/);
    expect(court).toHaveTextContent('Resultado publicado (2022)');
    expect(court).toHaveTextContent('1 cargo');
    expect(court).not.toHaveTextContent('Previsto');
  });

  it('shows the empty state with a way out', () => {
    renderCatalog([], { filters: { level: 'technician' } });
    const state = screen.getByText('Nenhum tribunal com esses filtros.').parentElement!;
    expect(within(state).getByRole('link', { name: 'Limpar filtros' })).toHaveAttribute(
      'href',
      '/catalog',
    );
  });
});

describe('SPEC-008 CA-19 — nothing to show', () => {
  it('offers a retry that keeps the filters when the load fails', () => {
    render(
      <CatalogView
        result={{ ok: false, error: 'load_failed' }}
        filters={{ branch: 'labor', status: 'expected' }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar o catálogo. Tente de novo em instantes.',
    );
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/catalog?branch=labor&status=expected',
    );
  });

  it('says that the catalog was not loaded when there are no courts', () => {
    renderCatalog([], { totals: { courts: 0, exams: 0, positions: 0 } });
    expect(screen.getByText('O catálogo ainda não foi carregado.')).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });
});
