import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ConfidencePicker } from './ConfidencePicker';

function renderInForm(props: Partial<Parameters<typeof ConfidencePicker>[0]> = {}) {
  render(
    <form aria-label="Resposta">
      <ConfidencePicker id="confidence" {...props} />
    </form>,
  );
  return screen.getByRole<HTMLFormElement>('form', { name: 'Resposta' });
}

describe('ConfidencePicker', () => {
  it('is a radio group "Confiança" with Chute, Dúvida and Certeza, none checked', () => {
    renderInForm();
    expect(screen.getByRole('group', { name: 'Confiança' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual([
      'guess',
      'doubt',
      'certain',
    ]);
    for (const name of ['Chute', 'Dúvida', 'Certeza']) {
      expect(screen.getByRole('radio', { name })).not.toBeChecked();
    }
  });

  it('submits the chosen value as "confidence"', async () => {
    const form = renderInForm();
    await userEvent.click(screen.getByText('Dúvida'));
    expect(new FormData(form).get('confidence')).toBe('doubt');
  });

  it('is operable with Tab, Space and the arrow keys', async () => {
    renderInForm();
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(screen.getByRole('radio', { name: 'Chute' })).toBeChecked();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Dúvida' })).toBeChecked();
  });

  it('keeps the value given back after a failed submission', () => {
    renderInForm({ defaultValue: 'certain' });
    expect(screen.getByRole('radio', { name: 'Certeza' })).toBeChecked();
  });

  it('explains that a guess does not count as firm', () => {
    renderInForm();
    expect(screen.getByRole('group')).toHaveAccessibleDescription(
      'Chute não conta como acerto firme no domínio.',
    );
  });

  it('shows the error with icon and text and describes the group by it', () => {
    renderInForm({ error: 'Escolha a confiança.' });
    const group = screen.getByRole('group', { name: 'Confiança' });
    expect(group).toHaveClass('gb-confidence--invalid');
    expect(group).toHaveAccessibleDescription(
      'Escolha a confiança. Chute não conta como acerto firme no domínio.',
    );
    expect(
      screen.getByText('Escolha a confiança.').parentElement?.querySelector('svg'),
    ).toBeInTheDocument();
  });
});
