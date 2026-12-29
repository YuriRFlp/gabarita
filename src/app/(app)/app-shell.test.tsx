import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './app-shell';

const pathname = vi.hoisted(() => vi.fn<() => string>());
vi.mock('next/navigation', () => ({ usePathname: pathname }));

function renderShell() {
  render(
    <AppShell logo={<span>Gabarita</span>} actions={<button type="button">Sair</button>}>
      <h1>Página</h1>
    </AppShell>,
  );
}

describe('AppShell', () => {
  beforeEach(() => pathname.mockReset());

  it('links to Configurações and marks it current on /settings', () => {
    pathname.mockReturnValue('/settings');
    renderShell();
    const link = screen.getByRole('link', { name: 'Configurações' });
    expect(link).toHaveAttribute('href', '/settings');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Mapa do edital/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('does not mark Configurações as current on other pages', () => {
    pathname.mockReturnValue('/topics');
    renderShell();
    expect(screen.getByRole('link', { name: 'Configurações' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: /Mapa do edital/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('gives every item an icon and no number', () => {
    pathname.mockReturnValue('/');
    renderShell();
    for (const name of [
      'Início',
      'Mapa do edital',
      'Catálogo',
      'Questões',
      'Revisão',
      'Configurações',
    ]) {
      const link = screen.getByRole('link', { name });
      expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
      expect(link).not.toHaveTextContent(/\d/);
    }
  });

  it('links to Catálogo right after the map and marks it current on a court page (SPEC-008 CA-15)', () => {
    pathname.mockReturnValue('/catalog/trt3');
    renderShell();
    const names = screen.getAllByRole('link').map((link) => link.textContent);
    expect(names.indexOf('Catálogo')).toBe(names.indexOf('Mapa do edital') + 1);
    const link = screen.getByRole('link', { name: 'Catálogo' });
    expect(link).toHaveAttribute('href', '/catalog');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('links to Revisão between Questões and Configurações and marks it current', () => {
    pathname.mockReturnValue('/review');
    renderShell();
    const names = screen.getAllByRole('link').map((link) => link.textContent);
    expect(names.indexOf('Revisão')).toBe(names.indexOf('Questões') + 1);
    expect(names.indexOf('Configurações')).toBeGreaterThan(names.indexOf('Revisão'));
    const link = screen.getByRole('link', { name: 'Revisão' });
    expect(link).toHaveAttribute('href', '/review');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('marks Questões as current on its sub-routes', () => {
    pathname.mockReturnValue('/questions/practice');
    renderShell();
    const link = screen.getByRole('link', { name: 'Questões' });
    expect(link).toHaveAttribute('href', '/questions');
    expect(link).toHaveAttribute('aria-current', 'page');
  });
});
