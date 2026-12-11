import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { coverageCell, questionBank } from './bank-fixtures';
import { CoverageTable } from './CoverageTable';

function renderTable(coverage = questionBank().coverage, coverageTarget = 30) {
  return render(<CoverageTable coverage={coverage} coverageTarget={coverageTarget} />);
}

describe('CoverageTable — CA-40', () => {
  it('shows one column header per board', () => {
    renderTable();

    expect(screen.getByRole('columnheader', { name: 'FCC' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cebraspe' })).toBeInTheDocument();
  });

  it('shows the court count and the "+N" of other agencies in the cell', () => {
    renderTable();

    const row = screen.getByRole('row', { name: /Banco de dados/ });
    const [fcc] = within(row).getAllByRole('cell');
    expect(fcc).toHaveTextContent('40');
    expect(within(fcc!).getByText('+5')).toBeInTheDocument();
  });

  it('omits "+N" when there are no other agencies', () => {
    renderTable();

    const row = screen.getByRole('row', { name: /Banco de dados/ });
    const cebraspe = within(row).getAllByRole('cell')[1];
    expect(cebraspe).not.toHaveTextContent('+');
  });

  it('marks a gap cell with hidden text and the gap class', () => {
    renderTable();

    const row = screen.getByRole('row', { name: /Banco de dados/ });
    const [fcc, cebraspe] = within(row).getAllByRole('cell');
    expect(cebraspe).toHaveClass('gb-coverage__cell--gap');
    expect(cebraspe).toHaveTextContent('12');
    expect(within(cebraspe!).getByText('abaixo da meta')).toBeInTheDocument();
    expect(fcc).not.toHaveClass('gb-coverage__cell--gap');
    expect(within(fcc!).queryByText('abaixo da meta')).not.toBeInTheDocument();
  });

  it('exposes a focusable named region', () => {
    renderTable();

    const region = screen.getByRole('region', { name: 'Tabela de cobertura por assunto e banca' });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('shows the target in the caption', () => {
    renderTable(undefined, 50);

    expect(screen.getByRole('table')).toHaveAccessibleName(/abaixo da meta de 50 é lacuna/);
  });

  it('shows the topic as the row header', () => {
    renderTable({
      examBoards: [{ id: 'fcc', name: 'FCC' }],
      rows: [{ topicId: 'redes', topicName: 'Redes', cells: [coverageCell({ topicId: 'redes' })] }],
      gaps: [],
    });

    expect(screen.getByRole('rowheader', { name: 'Redes' })).toBeInTheDocument();
  });
});
