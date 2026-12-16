import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OfflineNotice } from './OfflineNotice';

const generatedAt = new Date('2026-12-15T11:40:00Z');

describe('OfflineNotice (CA-14)', () => {
  it.each([
    [false, false, 'Sem conexão: revisando o que foi baixado às 08h40.'],
    [false, true, 'Sem conexão: só a revisão funciona offline.'],
    [true, false, 'Você está conectado, revisando o que foi baixado às 08h40.'],
  ])('online=%s, from another page=%s', (online, fromOther, message) => {
    render(<OfflineNotice online={online} fromOther={fromOther} generatedAt={generatedAt} />);

    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(screen.queryByRole('link', { name: 'Voltar para a revisão online' }) !== null).toBe(
      online,
    );
  });
});
