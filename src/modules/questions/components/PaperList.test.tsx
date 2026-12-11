import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { paperRow } from './bank-fixtures';
import { PaperList } from './PaperList';

describe('PaperList — CA-42, CA-64', () => {
  it('shows the column headers', () => {
    render(<PaperList papers={[paperRow()]} />);

    for (const name of [
      'Banca',
      'Órgão',
      'Tipo',
      'Ano',
      'Cargo',
      'Questões',
      'Anuladas',
      'Desatualizadas',
      'Carregada em',
    ]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
  });

  it('shows the paper data in its row', () => {
    render(<PaperList papers={[paperRow()]} />);

    const row = screen.getAllByRole('row')[1]!;
    const cells = within(row).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'FCC',
      'Tribunal',
      '2024',
      'Analista Judiciário - TI',
      '60',
      '2',
      '1',
      '09/03/2026',
    ]);
  });

  it('links the agency to the paper detail', () => {
    render(<PaperList papers={[paperRow({ href: '/questions/papers/p-9' })]} />);

    expect(screen.getByRole('link', { name: 'TRT-99' })).toHaveAttribute(
      'href',
      '/questions/papers/p-9',
    );
  });

  it('labels an agency that is not a court as "Outro órgão"', () => {
    render(<PaperList papers={[paperRow({ agencyKind: 'other' })]} />);

    expect(screen.getByRole('cell', { name: 'Outro órgão' })).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: 'Tribunal' })).not.toBeInTheDocument();
  });

  it('shows one row per paper in the received order', () => {
    render(
      <PaperList
        papers={[paperRow({ id: 'a', agency: 'TRT-1' }), paperRow({ id: 'b', agency: 'TRF-2' })]}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['TRT-1', 'TRF-2']);
  });

  it('exposes a focusable named region', () => {
    render(<PaperList papers={[paperRow()]} />);

    expect(screen.getByRole('region', { name: 'Tabela de provas' })).toHaveAttribute(
      'tabindex',
      '0',
    );
  });
});
