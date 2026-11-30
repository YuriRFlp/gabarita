import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CopyButton } from './CopyButton';

function setup() {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  render(<CopyButton text="o prompt" label="Copiar prompt" copiedMessage="Prompt copiado" />);
  return { user, writeText };
}

describe('CopyButton', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders nothing on the server, where there is no clipboard', () => {
    expect(renderToString(<CopyButton text="o prompt" />)).toBe('');
  });

  it('starts with an empty live region', () => {
    setup();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('copies the text and announces it', async () => {
    const { user, writeText } = setup();
    await user.click(screen.getByRole('button', { name: 'Copiar prompt' }));
    expect(writeText).toHaveBeenCalledWith('o prompt');
    expect(screen.getByRole('status')).toHaveTextContent('Prompt copiado');
    expect(screen.getByRole('status').querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('explains how to copy by hand when the clipboard is refused', async () => {
    const { user, writeText } = setup();
    writeText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    await user.click(screen.getByRole('button', { name: 'Copiar prompt' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Não foi possível copiar. Selecione o texto e copie.',
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Prompt copiado');
  });
});
