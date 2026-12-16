import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

const texts = {
  title: 'Sair sem enviar as revisões?',
  description: '2 revisões serão apagadas.',
  confirmLabel: 'Sair e apagar',
  cancelLabel: 'Cancelar',
};

function renderDialog(open: boolean) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ConfirmDialog {...texts} open={open} onConfirm={onConfirm} onCancel={onCancel} />,
  );
  return { ...view, onConfirm, onCancel };
}

describe('ConfirmDialog', () => {
  it('is a modal dialog named by its title and described by its text', () => {
    renderDialog(true);

    const dialog = screen.getByRole('dialog', { name: texts.title });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(texts.description);
    expect(screen.getByRole('heading', { level: 2, name: texts.title })).toBeInTheDocument();
  });

  it('lives in the body, out of a hidden container that declares it', () => {
    render(
      <div data-testid="hidden" hidden>
        <ConfirmDialog {...texts} open onConfirm={vi.fn()} onCancel={vi.fn()} />
      </div>,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.parentElement).toBe(document.body);
    expect(screen.getByTestId('hidden')).not.toContainElement(dialog);
  });

  it('puts the first focus on cancel, before confirm in the tab order', () => {
    renderDialog(true);

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Cancelar', 'Sair e apagar']);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  it('answers through its buttons', async () => {
    const { onConfirm, onCancel } = renderDialog(true);

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'Sair e apagar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('hands Esc to the caller instead of closing by itself', () => {
    const { onCancel } = renderDialog(true);
    const dialog = screen.getByRole('dialog');

    const cancel = new Event('cancel', { cancelable: true });
    fireEvent(dialog, cancel);

    expect(cancel.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute('open');
  });

  it('keeps Esc from reaching what surrounds it', async () => {
    const onKeyDown = vi.fn();
    render(
      <div onKeyDown={onKeyDown}>
        <ConfirmDialog {...texts} open onConfirm={vi.fn()} onCancel={vi.fn()} />
      </div>,
    );

    await userEvent.keyboard('{Escape}');

    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it('opens and closes with the open property', () => {
    const { rerender, onConfirm, onCancel } = renderDialog(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const props = { ...texts, onConfirm, onCancel };
    rerender(<ConfirmDialog {...props} open />);
    expect(screen.getByRole('dialog')).toHaveAttribute('open');

    rerender(<ConfirmDialog {...props} open={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
