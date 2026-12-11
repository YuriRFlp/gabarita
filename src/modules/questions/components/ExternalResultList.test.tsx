import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { externalEntry } from './external-results-fixtures';
import { ExternalResultList } from './ExternalResultList';

describe('ExternalResultList — CA-59', () => {
  it('shows the rows in the received order, with the date as dd/mm/yyyy', () => {
    render(
      <ExternalResultList
        results={[
          externalEntry({ id: 'r-2', topicName: 'Redes', answeredOn: '2026-03-09' }),
          externalEntry({ id: 'r-1', topicName: 'Segurança', answeredOn: '2026-02-01' }),
        ]}
      />,
    );

    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent('Redes');
    expect(within(rows[0]!).getByText('09/03/2026')).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('rowheader')).toHaveTextContent('Segurança');
    expect(within(rows[1]!).getByText('01/02/2026')).toBeInTheDocument();
  });

  it('shows board, platform, counts and firm hits', () => {
    render(<ExternalResultList results={[externalEntry()]} />);

    const row = screen.getAllByRole('row')[1]!;
    const cells = within(row).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      '09/03/2026',
      'FCC',
      'Plataforma Fictícia',
      '20',
      '15',
      '12',
      'Excluir',
    ]);
  });

  it('shows "—" when board and platform are null', () => {
    render(
      <ExternalResultList
        results={[externalEntry({ examBoardId: null, examBoardName: null, platform: null })]}
      />,
    );

    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('links "Excluir" to the entry confirmation — CA-60', () => {
    render(<ExternalResultList results={[externalEntry({ id: 'r-9' })]} />);

    expect(
      screen.getByRole('link', { name: 'Excluir lançamento de 09/03/2026, Banco de dados' }),
    ).toHaveAttribute('href', '/questions/external?confirm=delete&id=r-9');
  });

  it('exposes the table in a focusable scrollable region', () => {
    render(<ExternalResultList results={[externalEntry()]} />);

    expect(screen.getByRole('region', { name: 'Tabela de lançamentos' })).toHaveAttribute(
      'tabindex',
      '0',
    );
  });
});
