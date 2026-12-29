import type { Locator, Page } from '@playwright/test';

export class CatalogPage {
  readonly heading: Locator;
  readonly meta: Locator;
  readonly count: Locator;
  readonly filterButton: Locator;
  readonly emptyState: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1, name: 'Catálogo', exact: true });
    this.meta = page.locator('.gb-page-header__meta');
    this.count = page.getByText(/^Mostrando \d+ de \d+ tribuna(l|is)$/);
    this.filterButton = page.getByRole('button', { name: 'Filtrar' });
    this.emptyState = page
      .locator('.gb-empty-state')
      .filter({ hasText: 'Nenhum tribunal com esses filtros.' });
  }

  async open(search = '') {
    return this.page.goto(`/catalog${search}`);
  }

  filter(label: 'Ramo' | 'UF' | 'Nível' | 'Situação'): Locator {
    return this.page.getByLabel(label, { exact: true });
  }

  card(acronym: string): Locator {
    return this.page.getByRole('article').filter({
      has: this.page.getByText(acronym, { exact: true }),
    });
  }
}
