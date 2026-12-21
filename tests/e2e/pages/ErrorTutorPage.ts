import { expect, type Locator, type Page } from '@playwright/test';

export const TUTOR_PATH = '/questions/tutor';

export class ErrorTutorPage {
  readonly heading: Locator;
  readonly requestHeading: Locator;
  readonly counter: Locator;
  readonly generateButton: Locator;
  readonly pack: Locator;
  readonly copyButton: Locator;
  readonly response: Locator;
  readonly checkButton: Locator;
  readonly importButton: Locator;
  /** A link without JavaScript, a button with it. */
  readonly discardButton: Locator;
  readonly discardLink: Locator;
  readonly discardDialog: Locator;
  readonly reviewLink: Locator;
  readonly backLink: Locator;
  readonly discarded: Locator;
  /** Next's route announcer also has role=alert, so the notice is looked up inside main only. */
  readonly alert: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1, name: 'Tutor de erros' });
    this.requestHeading = page.getByRole('heading', { level: 1, name: 'Tutoria' });
    this.counter = page.getByText(/^\d+ de 10 escolhidas/);
    this.generateButton = page.getByRole('button', { name: 'Gerar pacote' });
    this.pack = page.getByRole('region', { name: 'Pacote para o Claude' });
    this.copyButton = page.getByRole('button', { name: 'Copiar', exact: true });
    this.response = page.getByLabel('Resposta do Claude');
    this.checkButton = page.getByRole('button', { name: 'Conferir' });
    this.importButton = page.getByRole('button', { name: /^Importar \d+ cart(ão|ões)$/ });
    this.discardButton = page.getByRole('button', { name: 'Descartar', exact: true });
    this.discardLink = page.getByRole('link', { name: 'Descartar', exact: true });
    this.discardDialog = page.getByRole('dialog', { name: 'Descartar esta tutoria?' });
    this.reviewLink = page.getByRole('link', { name: 'Ir para a revisão' });
    this.backLink = page.getByRole('link', { name: 'Voltar ao tutor' });
    this.discarded = page.getByText('Esta tutoria foi descartada.');
    this.alert = page.getByRole('main').getByRole('alert');
  }

  async open(query = '') {
    await this.page.goto(`${TUTOR_PATH}${query}`);
    await expect(this.heading).toBeVisible();
  }

  question(questionId: string): Locator {
    // The accessible name is the statement, which repeats between test runs; the id does not.
    return this.page.locator(`input#tutor-${questionId}`);
  }

  /** The label is the pointer and touch target of the native checkbox. */
  questionLabel(questionId: string): Locator {
    return this.page.locator(`label[for="tutor-${questionId}"]`);
  }

  /** "Questão N" of the preview or of the imported explanation. */
  item(order: number): Locator {
    return this.page
      .getByRole('group')
      .filter({ has: this.page.locator('summary', { hasText: `Questão ${order}` }) });
  }

  summary(order: number): Locator {
    return this.page.locator('summary').filter({ hasText: `Questão ${order}` });
  }

  card(front: string): Locator {
    return this.page.getByRole('checkbox', { name: front });
  }

  cardLabel(front: string): Locator {
    return this.page.locator('label').filter({ hasText: front });
  }

  created(text: string): Locator {
    return this.page.getByRole('status').filter({ hasText: text });
  }

  async openAllItems() {
    const closed = this.page.locator('details:not([open]) > summary');
    await expect(this.page.locator('details').first()).toBeVisible();
    // Each click removes one match, so the first is taken again every time.
    for (let left = await closed.count(); left > 0; left -= 1) {
      await closed.first().click();
      await expect(closed).toHaveCount(left - 1);
    }
  }
}
