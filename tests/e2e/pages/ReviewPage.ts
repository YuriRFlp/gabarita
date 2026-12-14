import type { Locator, Page } from '@playwright/test';

export const RATING_NAMES = ['Errei', 'Difícil', 'Bom', 'Fácil'] as const;
export type RatingName = (typeof RATING_NAMES)[number];

export class ReviewPage {
  readonly heading: Locator;
  /** Titles of the sides of the card; they take the focus when the card changes. */
  readonly questionTitle: Locator;
  readonly conceptTitle: Locator;
  readonly answerTitle: Locator;
  readonly queueTitle: Locator;
  readonly counts: Locator;
  readonly revealLink: Locator;
  readonly back: Locator;
  readonly ratingGroup: Locator;
  readonly ratedStatus: Locator;
  /** Next's route announcer also has role=alert, so the notice is looked up inside main only. */
  readonly alert: Locator;

  constructor(readonly page: Page) {
    const title = (name: string) => page.getByRole('heading', { level: 2, name, exact: true });
    this.heading = page.getByRole('heading', { level: 1, name: 'Revisão' });
    this.questionTitle = title('Pergunta');
    this.conceptTitle = title('Conceito');
    this.answerTitle = title('Resposta');
    this.queueTitle = title('Fila de hoje');
    this.counts = page.getByText(/^Aprendendo \d+ · Para revisar \d+ · Novos \d+$/);
    this.revealLink = page.getByRole('link', { name: 'Mostrar resposta' });
    this.back = page.getByRole('region', { name: 'Verso do cartão' });
    this.ratingGroup = page.getByRole('group', { name: 'Sua nota' });
    this.ratedStatus = page.getByRole('status').filter({ hasText: 'Nota registrada' });
    this.alert = page.getByRole('main').getByRole('alert');
  }

  async open() {
    return this.page.goto('/review');
  }

  ratingButton(name: RatingName): Locator {
    return this.ratingGroup.getByRole('button', { name: new RegExp(`^${name} · `) });
  }

  async reveal() {
    await this.revealLink.click();
  }

  async rate(name: RatingName) {
    await this.ratingButton(name).click();
  }

  /** The id the next rating will be logged with; the hidden field has no role or label. */
  async eventId(): Promise<string> {
    return this.ratingGroup.locator('input[name="eventId"]').first().inputValue();
  }
}
