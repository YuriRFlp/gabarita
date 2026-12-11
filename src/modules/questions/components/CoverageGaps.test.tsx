import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { coverageGap } from './bank-fixtures';
import { CoverageGaps } from './CoverageGaps';

describe('CoverageGaps — CA-41', () => {
  it('shows topic, board and "N questões de <target>"', () => {
    render(<CoverageGaps gaps={[coverageGap({ courts: 12 })]} coverageTarget={30} />);

    const item = within(screen.getByRole('list', { name: 'Lacunas prioritárias' })).getByRole(
      'listitem',
    );
    expect(item).toHaveTextContent('Banco de dados');
    expect(item).toHaveTextContent('FCC');
    expect(item).toHaveTextContent('12 questões de 30');
  });

  it('uses the singular for one question', () => {
    render(<CoverageGaps gaps={[coverageGap({ courts: 1 })]} coverageTarget={30} />);

    expect(screen.getByText('1 questão de 30')).toBeInTheDocument();
  });

  it('shows at most 10 gaps', () => {
    const gaps = Array.from({ length: 11 }, (_, index) =>
      coverageGap({ topicId: `t${index}`, topicName: `Assunto ${index}` }),
    );
    render(<CoverageGaps gaps={gaps} coverageTarget={30} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(screen.queryByText('Assunto 10')).not.toBeInTheDocument();
  });

  it('shows exactly 10 gaps when there are 10', () => {
    const gaps = Array.from({ length: 10 }, (_, index) =>
      coverageGap({ topicId: `t${index}`, topicName: `Assunto ${index}` }),
    );
    render(<CoverageGaps gaps={gaps} coverageTarget={30} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(10);
  });

  it('keeps the received order', () => {
    const gaps = [
      coverageGap({ topicId: 'b', topicName: 'Beta' }),
      coverageGap({ topicId: 'a', topicName: 'Alfa' }),
    ];
    render(<CoverageGaps gaps={gaps} coverageTarget={30} />);

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Beta');
    expect(items[1]).toHaveTextContent('Alfa');
  });

  it('shows "Nenhuma lacuna" without a list when there are no gaps', () => {
    render(<CoverageGaps gaps={[]} coverageTarget={30} />);

    expect(screen.getByText(/Nenhuma lacuna/)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('has no import or generate links (Amendment 3)', () => {
    render(<CoverageGaps gaps={[coverageGap()]} coverageTarget={30} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
