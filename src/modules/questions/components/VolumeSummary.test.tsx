import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VolumeSummary } from './VolumeSummary';

const ZERO = { inApp: 0, external: 0, total: 0 };

describe('VolumeSummary — CA-58', () => {
  it('shows the total and the in-app and external split in both windows', () => {
    render(
      <VolumeSummary
        volume={{
          last7Days: { inApp: 4, external: 20, total: 24 },
          last30Days: { inApp: 10, external: 50, total: 60 },
        }}
      />,
    );

    expect(screen.getByText('Últimos 7 dias')).toBeInTheDocument();
    expect(screen.getByText('24 questões')).toBeInTheDocument();
    expect(screen.getByText('4 na aplicação · 20 externas')).toBeInTheDocument();
    expect(screen.getByText('Últimos 30 dias')).toBeInTheDocument();
    expect(screen.getByText('60 questões')).toBeInTheDocument();
    expect(screen.getByText('10 na aplicação · 50 externas')).toBeInTheDocument();
  });

  it('uses the singular with exactly 1 question', () => {
    render(
      <VolumeSummary
        volume={{ last7Days: { inApp: 1, external: 0, total: 1 }, last30Days: ZERO }}
      />,
    );

    expect(screen.getByText('1 questão')).toBeInTheDocument();
  });

  it('uses the plural with zero questions', () => {
    render(<VolumeSummary volume={{ last7Days: ZERO, last30Days: ZERO }} />);

    expect(screen.getAllByText('0 questões')).toHaveLength(2);
  });
});
