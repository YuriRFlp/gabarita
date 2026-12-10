import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Option } from './Option';

function renderGroup() {
  return render(
    <fieldset>
      <legend>Alternativas</legend>
      <Option name="answer" value="A" letter="A">
        WHERE
      </Option>
      <Option name="answer" value="B" letter="B">
        HAVING
      </Option>
    </fieldset>,
  );
}

describe('Option', () => {
  it('is a native radio named by the spoken letter and the text', () => {
    renderGroup();
    expect(screen.getByRole('group', { name: 'Alternativas' })).toBeInTheDocument();
    const radio = screen.getByRole('radio', { name: /^Alternativa A:\s*WHERE$/ });
    expect(radio).toHaveAttribute('value', 'A');
    expect(radio).toHaveAttribute('name', 'answer');
  });

  it('hides the bubble with the letter from screen readers', () => {
    const { container } = renderGroup();
    const bubble = container.querySelector('.gb-option__letter');
    expect(bubble).toHaveTextContent('A');
    expect(bubble).toHaveAttribute('aria-hidden', 'true');
  });

  it('selects by clicking anywhere on the label', async () => {
    renderGroup();
    await userEvent.click(screen.getByText('HAVING'));
    expect(screen.getByRole('radio', { name: /^Alternativa B:\s*HAVING$/ })).toBeChecked();
  });

  it('is operable with Tab, Space and the arrow keys', async () => {
    renderGroup();
    const first = screen.getByRole('radio', { name: /^Alternativa A:\s*WHERE$/ });
    const second = screen.getByRole('radio', { name: /^Alternativa B:\s*HAVING$/ });
    await userEvent.tab();
    expect(first).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(first).toBeChecked();
    await userEvent.keyboard('{ArrowDown}');
    expect(second).toBeChecked();
    expect(second).toHaveFocus();
  });

  it('drops the spoken prefix when it is null', () => {
    render(
      <Option name="answer" value="C" letter="C" spokenPrefix={null}>
        Certo
      </Option>,
    );
    expect(screen.getByRole('radio', { name: 'Certo' })).toBeInTheDocument();
  });

  it('adds the selected class to a controlled checked option', () => {
    const { container } = render(
      <Option name="answer" value="A" letter="A" checked readOnly>
        WHERE
      </Option>,
    );
    expect(container.querySelector('.gb-option')).toHaveClass('gb-option--selected');
  });

  it.each([
    ['correct', 'Gabarito'],
    ['wrong', 'Sua resposta'],
  ] as const)('shows a %s result with icon and text, without a radio', (result, status) => {
    const { container } = render(
      <Option mode="review" letter="B" result={result} status={status}>
        HAVING
      </Option>,
    );
    expect(screen.queryByRole('radio')).toBeNull();
    expect(container.querySelector('.gb-option')).toHaveClass(
      'gb-option--static',
      `gb-option--${result}`,
    );
    const label = screen.getByText(status);
    expect(label).toHaveClass('gb-option__status');
    expect(label.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows no status on a reviewed option that is neither marked nor the answer key', () => {
    const { container } = render(
      <Option mode="review" letter="C">
        ORDER BY
      </Option>,
    );
    expect(container.querySelector('.gb-option__status')).toBeNull();
    expect(container.querySelector('.gb-option')).not.toHaveClass('gb-option--correct');
  });
});
