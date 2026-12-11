import { expect, type Locator, type Page } from '@playwright/test';

export const QUESTIONS_PATH = '/questions';

export class QuestionBankPage {
  readonly heading: Locator;
  readonly externalLink: Locator;
  readonly exportLink: Locator;
  readonly coverageRegion: Locator;
  readonly papersRegion: Locator;
  readonly mainNavigation: Locator;
  readonly menuButton: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1, name: 'Banco de questões' });
    this.externalLink = page.getByRole('link', { name: 'Lançar resultado externo' });
    this.exportLink = page.getByRole('link', { name: 'Exportar' });
    this.coverageRegion = page.getByRole('region', {
      name: 'Tabela de cobertura por assunto e banca',
    });
    this.papersRegion = page.getByRole('region', { name: 'Tabela de provas' });
    this.mainNavigation = page.getByRole('navigation', { name: 'Principal' });
    this.menuButton = page.getByRole('button', { name: 'Menu' });
  }

  async open() {
    await this.page.goto(QUESTIONS_PATH);
    await expect(this.heading).toBeVisible();
  }

  paperRow(agency: string): Locator {
    return this.papersRegion.getByRole('row').filter({ hasText: agency });
  }

  paperLink(agency: string): Locator {
    return this.papersRegion.getByRole('link', { name: agency });
  }

  coverageRow(topic: string): Locator {
    return this.coverageRegion
      .getByRole('row')
      .filter({ has: this.page.getByRole('rowheader', { name: topic, exact: true }) });
  }

  navigationLink(name: string): Locator {
    return this.mainNavigation.getByRole('link', { name });
  }

  /** Below 1024 px the navigation lives inside the "Menu" button. */
  async openMenuIfPresent() {
    if (!(await this.menuButton.isVisible())) return;
    await expect(async () => {
      if ((await this.menuButton.getAttribute('aria-expanded')) !== 'true') {
        await this.menuButton.click();
      }
      await expect(this.menuButton).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
    }).toPass();
  }
}

export class PaperDetailPage {
  constructor(readonly page: Page) {}

  async open(paperId: string) {
    return this.page.goto(`${QUESTIONS_PATH}/papers/${paperId}`);
  }

  heading(title: string | RegExp): Locator {
    return this.page.getByRole('heading', { level: 1, name: title });
  }

  fact(term: string): Locator {
    return this.page.getByRole('main').getByText(term, { exact: true }).locator('..');
  }

  questionItem(text: string): Locator {
    return this.page.getByRole('listitem').filter({ hasText: text });
  }
}
