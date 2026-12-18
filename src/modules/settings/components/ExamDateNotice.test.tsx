import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExamDateNotice } from './ExamDateNotice';

const EXAM = '2027-03-10';

describe('SPEC-019 CA-25 — exam date notice', () => {
  it('counts the days left in the final stretch', () => {
    render(<ExamDateNotice notice={{ phase: 'final_stretch', examDate: EXAM, daysLeft: 9 }} />);
    expect(
      screen.getByText('Reta final: faltam 9 dias para a prova de 10/03/2027.'),
    ).toBeInTheDocument();
  });

  it('says "falta 1 dia" on the eve', () => {
    render(<ExamDateNotice notice={{ phase: 'final_stretch', examDate: EXAM, daysLeft: 1 }} />);
    expect(
      screen.getByText('Reta final: falta 1 dia para a prova de 10/03/2027.'),
    ).toBeInTheDocument();
  });

  it('wishes a good exam on the exam day', () => {
    render(<ExamDateNotice notice={{ phase: 'exam_day', examDate: EXAM, daysLeft: 0 }} />);
    expect(screen.getByText('Boa prova!')).toBeInTheDocument();
  });

  it('asks to update the target after the exam, with the link only when asked', () => {
    const { unmount } = render(
      <ExamDateNotice
        notice={{ phase: 'after_exam', examDate: EXAM, daysLeft: -2 }}
        settingsLink
      />,
    );
    expect(
      screen.getByText('A prova de 10/03/2027 já passou. Atualize o concurso-alvo ou a data.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Configurações' })).toHaveAttribute(
      'href',
      '/settings',
    );
    unmount();

    render(<ExamDateNotice notice={{ phase: 'after_exam', examDate: EXAM, daysLeft: -2 }} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('does not offer the link before the exam', () => {
    render(
      <ExamDateNotice
        notice={{ phase: 'final_stretch', examDate: EXAM, daysLeft: 9 }}
        settingsLink
      />,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('is an info notice with an icon, not an alert, and cannot be closed', () => {
    const { container } = render(
      <ExamDateNotice notice={{ phase: 'exam_day', examDate: EXAM, daysLeft: 0 }} />,
    );
    expect(container.querySelector('.gb-notice--info svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders nothing without a notice (no date or a regular phase)', () => {
    const { container } = render(<ExamDateNotice notice={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
