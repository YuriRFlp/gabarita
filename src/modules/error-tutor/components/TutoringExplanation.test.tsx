import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TutoringExplanation } from './TutoringExplanation';

describe('TutoringExplanation', () => {
  it('shows each question read only, with its sources and notes (CA-21)', () => {
    render(
      <TutoringExplanation
        items={[
          {
            order: 1,
            questionId: 'q1',
            statement: null,
            format: 'multiple_choice',
            answerKey: 'A',
            whyCorrect: 'Texto **fictício** da explicação.',
            options: [
              { letter: 'A', verdict: 'correct', why: 'Porque sim.' },
              { letter: 'B', verdict: 'wrong', why: 'Porque não.' },
            ],
            exactPoint: null,
            sources: [{ text: 'Norma fictícia 1.2', certainty: 'confirmed' }],
            sourceUnknown: false,
            outdated: { reason: 'Norma revogada', replacedBy: 'Norma nova' },
          },
        ]}
      />,
    );

    expect(screen.getByText('Questão 1')).toBeInTheDocument();
    expect(screen.getByText('Esta questão não está mais no banco.')).toBeInTheDocument();
    expect(screen.getByText('fictício')).toBeInTheDocument();
    for (const verdict of ['A: Correta', 'B: Errada']) {
      expect(screen.getByText(verdict).parentElement?.querySelector('svg')).not.toBeNull();
    }
    expect(screen.getByText('Norma fictícia 1.2')).toBeInTheDocument();
    expect(screen.queryByText('Fonte não confirmada')).not.toBeInTheDocument();
    expect(screen.getByText(/Possivelmente desatualizada/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
