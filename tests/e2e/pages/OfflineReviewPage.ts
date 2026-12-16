import type { Locator, Page } from '@playwright/test';
import { ReviewPage } from './ReviewPage.ts';

export const OFFLINE_URL = '/review/offline';

/** /review/offline and the offline parts of /review (SPEC-021). */
export class OfflineReviewPage extends ReviewPage {
  /** A button here: the online page has a link. */
  readonly revealButton: Locator;
  readonly downloadedNotice: Locator;
  readonly reviewOnlyNotice: Locator;
  readonly pendingCount: Locator;
  readonly sendButton: Locator;
  readonly backOnlineLink: Locator;

  constructor(page: Page) {
    super(page);
    this.revealButton = page.getByRole('button', { name: 'Mostrar resposta' });
    this.downloadedNotice = page.getByText(
      /^Sem conexão: revisando o que foi baixado às \d{2}h\d{2}\.$/,
    );
    this.reviewOnlyNotice = page.getByText('Sem conexão: só a revisão funciona offline.');
    this.pendingCount = page.getByText(/^\d+ (revisão|revisões) aguardando envio$/);
    this.sendButton = page.getByRole('button', { name: 'Enviar agora' });
    this.backOnlineLink = page.getByRole('link', { name: 'Voltar para a revisão online' });
  }

  async openShell(search = '') {
    return this.page.goto(`${OFFLINE_URL}${search}`);
  }

  async revealOffline() {
    await this.revealButton.click();
  }
}
