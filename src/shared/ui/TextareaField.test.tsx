import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextareaField } from './TextareaField';

describe('TextareaField', () => {
  it('associates the label and passes native attributes through', () => {
    render(<TextareaField id="raw" label="Resposta" name="rawResponse" readOnly />);
    const field = screen.getByRole('textbox', { name: 'Resposta' });
    expect(field).toHaveAttribute('id', 'raw');
    expect(field).toHaveAttribute('name', 'rawResponse');
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveAttribute('rows', '5');
    expect(field).not.toHaveAttribute('aria-describedby');
    expect(field).not.toHaveClass('gb-field__textarea--code');
  });

  it('uses the code font when asked', () => {
    render(<TextareaField id="raw" label="Resposta" code />);
    expect(screen.getByLabelText('Resposta')).toHaveClass(
      'gb-field__textarea',
      'gb-field__textarea--code',
    );
  });

  it('marks the field invalid and describes it by the error, keeping other descriptions', () => {
    render(
      <>
        <p id="help">Cole o JSON.</p>
        <TextareaField id="raw" label="Resposta" aria-describedby="help" error="JSON inválido." />
      </>,
    );
    const field = screen.getByLabelText('Resposta');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('Cole o JSON. JSON inválido.');
  });

  it('has no counter by default', () => {
    const { container } = render(<TextareaField id="raw" label="Resposta" />);
    expect(container.querySelector('.gb-field__counter')).toBeNull();
  });

  it('counts the characters against the limit while typing', async () => {
    const onChange = vi.fn();
    render(
      <TextareaField
        id="reason"
        label="Motivo"
        showCount
        maxLength={500}
        defaultValue="abc"
        onChange={onChange}
      />,
    );
    const field = screen.getByLabelText('Motivo');
    expect(field).toHaveAccessibleDescription('3 de 500 caracteres');
    await userEvent.type(field, 'de');
    expect(field).toHaveAccessibleDescription('5 de 500 caracteres');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('goes back to the initial count when the form is reset', async () => {
    render(
      <form aria-label="Marca">
        <TextareaField id="reason" label="Motivo" showCount />
      </form>,
    );
    await userEvent.type(screen.getByLabelText('Motivo'), 'ab');
    expect(screen.getByText('2 caracteres')).toBeInTheDocument();
    fireEvent.reset(screen.getByRole('form', { name: 'Marca' }));
    expect(screen.getByText('0 caracteres')).toBeInTheDocument();
  });

  it('follows a controlled value', () => {
    render(<TextareaField id="reason" label="Motivo" showCount value="abcd" readOnly />);
    expect(screen.getByText('4 caracteres')).toBeInTheDocument();
  });
});
