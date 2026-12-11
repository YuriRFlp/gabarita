import { expect, test as base } from '@playwright/test';
import {
  BANK_TOPIC,
  BOARD_NAME,
  FINAL_AGENCY,
  OUTDATED_MARKED_ON,
  OUTDATED_REASON,
  OUTDATED_REPLACED_BY,
  PRELIMINARY_AGENCY,
  purgeQuestionBank,
  seedQuestionBank,
  topicName,
  type SeededBank,
} from './data/question-bank.ts';
import { HomePage } from './pages/HomePage.ts';
import { LoginPage } from './pages/LoginPage.ts';
import { PaperDetailPage, QuestionBankPage } from './pages/QuestionBankPage.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator } from './support/focus.ts';
import { scrollWidth } from './support/layout.ts';
import { BASE_URL } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import {
  createDisposableUser,
  deleteDisposableUser,
  type DisposableUser,
} from './support/users.ts';

const NO_SESSION = { cookies: [], origins: [] };
const EXPORT_PATH = '/questions/export';

type Session = Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>;
type Account = { user: DisposableUser; session: Session };

// One user and one login for the file (local Supabase limits sign-ins).
const test = base.extend<object, { account: Account; bank: SeededBank }>({
  account: [
    async ({ browser }, provide) => {
      const user = await createDisposableUser();
      const context = await browser.newContext({ storageState: NO_SESSION, baseURL: BASE_URL });
      const page = await context.newPage();
      const login = new LoginPage(page);
      await login.open();
      await login.login(user.email, user.password);
      await expect(new HomePage(page).heading).toBeVisible();
      const session = await context.storageState();
      await context.close();
      await provide({ user, session });
      await deleteDisposableUser(user);
    },
    { scope: 'worker' },
  ],
  // Papers are fictitious and read only; they are removed when the worker ends.
  bank: [
    async ({}, provide) => {
      const bank = await seedQuestionBank();
      await provide(bank);
      await purgeQuestionBank();
    },
    { scope: 'worker', auto: true },
  ],
  storageState: async ({ account }, provide) => {
    await provide(account.session);
  },
});

test.describe('Journey 10 — question bank', () => {
  test('CA-42, CA-64 — the seeded bank lists its papers with counts and a link to the detail', async ({
    page,
    bank,
  }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();

    await expect(page).toHaveTitle(/Banco de questões/);
    await expect(page.getByText(/^\d+ questões? · \d+ provas?$/)).toBeVisible();
    await expect(page.getByText('O banco ainda está vazio')).toHaveCount(0);

    const finalRow = bankPage.paperRow(FINAL_AGENCY);
    await expect(finalRow).toContainText(BOARD_NAME);
    await expect(finalRow).toContainText('Tribunal');
    await expect(finalRow).toContainText('2024');
    await expect(finalRow).toContainText('Analista Fictício do Banco');
    // Questions, annulled and outdated, in column order.
    const cells = finalRow.getByRole('cell');
    await expect(cells.nth(4)).toHaveText('3');
    await expect(cells.nth(5)).toHaveText('1');
    await expect(cells.nth(6)).toHaveText('1');
    await expect(bankPage.paperRow(PRELIMINARY_AGENCY)).toContainText('Outro órgão');

    await expect(bankPage.paperLink(FINAL_AGENCY)).toHaveAttribute(
      'href',
      `/questions/papers/${bank.finalPaperId}`,
    );
    await bankPage.paperLink(PRELIMINARY_AGENCY).click();
    await expect(page).toHaveURL(`/questions/papers/${bank.preliminaryPaperId}`);
  });

  test('CA-40, CA-41 — the coverage table marks the pair below the target as a gap', async ({
    page,
  }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();
    const name = await topicName(BANK_TOPIC);

    const headers = bankPage.coverageRegion.getByRole('columnheader');
    await expect(headers.first()).toHaveText('Assunto');
    const column = (await headers.allTextContents()).indexOf(BOARD_NAME);
    expect(column, 'the board column of the seeded papers').toBeGreaterThan(0);

    // One eligible question (the annulled and the outdated one do not count), far below 30.
    const cell = bankPage
      .coverageRow(name)
      .getByRole('cell')
      .nth(column - 1);
    await expect(cell).toContainText('abaixo da meta');
    await expect(cell).toHaveClass(/gb-coverage__cell--gap/);
    await expect(cell).toContainText(/^1(?!\d)/);

    await expect(page.getByRole('heading', { name: 'Lacunas prioritárias' })).toBeVisible();
    await expect(page.getByText(/Abaixo de 30 num par com prioridade é lacuna/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Importar|Gerar/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Importar|Gerar/ })).toHaveCount(0);
  });

  test('CA-42 — "Praticar" opens the practice page', async ({ page }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();

    await page.getByRole('link', { name: 'Praticar' }).click();
    await expect(page).toHaveURL('/questions/practice');
  });

  test('CA-42 — the volume section and the link to external results', async ({ page }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();

    await expect(page.getByRole('heading', { name: 'Volume de questões' })).toBeVisible();
    await expect(page.getByText('Últimos 7 dias', { exact: true })).toBeVisible();
    await expect(page.getByText('Últimos 30 dias', { exact: true })).toBeVisible();

    await bankPage.externalLink.click();
    await expect(page).toHaveURL('/questions/external');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Resultados externos' }),
    ).toBeVisible();
  });

  test('CA-67 — the detail of a final paper: header, key status, totals and marks, read only', async ({
    page,
    bank,
  }) => {
    const detail = new PaperDetailPage(page);
    const response = await detail.open(bank.finalPaperId);
    expect(response?.status()).toBe(200);

    await expect(detail.heading(`${BOARD_NAME} · ${FINAL_AGENCY} · 2024`)).toBeVisible();
    await expect(page.getByText('Analista Fictício do Banco')).toBeVisible();
    await expect(detail.fact('Gabarito')).toContainText('Definitivo');
    await expect(detail.fact('Questões')).toContainText('3');
    await expect(detail.fact('Anuladas')).toContainText('1');
    await expect(detail.fact('Desatualizadas')).toContainText('1');
    await expect(page.getByText(/gabarito desta prova é preliminar/)).toHaveCount(0);

    await expect(detail.questionItem('Enunciado fictício regular')).not.toContainText('Anulada');
    await expect(detail.questionItem('Enunciado fictício regular')).not.toContainText(
      'Desatualizada',
    );
    await expect(detail.questionItem('Enunciado fictício anulado')).toContainText('Anulada');
    await expect(detail.questionItem('Enunciado fictício desatualizado')).toContainText(
      `Desatualizada: ${OUTDATED_REASON} · substituída por ${OUTDATED_REPLACED_BY} · marcada em ${OUTDATED_MARKED_ON}`,
    );

    // Amendment 3: the app does not write to the bank.
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    await expect(page.getByText(/Marcar como desatualizada|Desmarcar/)).toHaveCount(0);

    await page.getByRole('link', { name: 'Voltar ao banco de questões' }).click();
    await expect(page).toHaveURL('/questions');
  });

  test('CA-67 — the detail of a preliminary paper says so', async ({ page, bank }) => {
    const detail = new PaperDetailPage(page);
    await detail.open(bank.preliminaryPaperId);

    await expect(detail.heading(`${BOARD_NAME} · ${PRELIMINARY_AGENCY} · 2024`)).toBeVisible();
    await expect(detail.fact('Gabarito')).toContainText('Preliminar');
    await expect(
      page.getByText('O gabarito desta prova é preliminar: pode mudar após os recursos.'),
    ).toBeVisible();
    await expect(detail.fact('Tipo do órgão')).toContainText('Outro órgão');
    await expect(detail.fact('Questões')).toContainText('1');
    await expect(detail.fact('Anuladas')).toContainText('0');
    await expect(detail.fact('Desatualizadas')).toContainText('0');
  });

  test('CA-67 — an unknown or malformed paper id is a 404 in Portuguese', async ({ page }) => {
    for (const id of ['00000000-0000-4000-8000-000000000000', 'nao-e-um-id']) {
      const response = await new PaperDetailPage(page).open(id);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada');
    }
  });

  test('CA-43 — the export is a JSON attachment with the papers and no personal data', async ({
    page,
  }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();
    await expect(bankPage.exportLink).toHaveAttribute('href', EXPORT_PATH);

    const response = await page.request.get(EXPORT_PATH);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(response.headers()['content-disposition']).toMatch(
      /^attachment; filename="gabarita-questoes-\d{4}-\d{2}-\d{2}\.json"$/,
    );

    const text = await response.text();
    const body = JSON.parse(text) as {
      schema_version: number;
      exported_at: string;
      papers: Array<{
        paper: { agency: string; answer_key_status: string };
        questions: Array<{
          statement: string;
          annulled: boolean;
          outdated: { reason: string; replaced_by: string; marked_on: string } | null;
        }>;
      }>;
    };
    expect(body.schema_version).toBe(1);
    expect(Number.isNaN(Date.parse(body.exported_at))).toBe(false);

    const finalPaper = body.papers.find((item) => item.paper.agency === FINAL_AGENCY);
    expect(finalPaper?.paper.answer_key_status).toBe('final');
    expect(finalPaper?.questions).toHaveLength(3);
    expect(finalPaper?.questions.filter((question) => question.annulled)).toHaveLength(1);
    expect(finalPaper?.questions.find((question) => question.outdated)?.outdated).toEqual({
      reason: OUTDATED_REASON,
      replaced_by: OUTDATED_REPLACED_BY,
      marked_on: '2026-12-01',
    });
    const preliminary = body.papers.find((item) => item.paper.agency === PRELIMINARY_AGENCY);
    expect(preliminary?.paper.answer_key_status).toBe('preliminary');

    // Answers and external results are personal and stay out of the file.
    expect(text).not.toMatch(/external_results|"answers"|confidence|guessed_correct_count|user_id/);
  });

  test('CA-43 — without a session the export redirects to the login', async ({ browser }) => {
    const context = await browser.newContext({ storageState: NO_SESSION, baseURL: BASE_URL });
    const response = await context.request.get(EXPORT_PATH, { maxRedirects: 0 });
    expect(response.status()).toBeGreaterThanOrEqual(300);
    expect(response.status()).toBeLessThan(400);
    expect(response.headers()['location']).toMatch(/^\/login/);
    expect(response.headers()['content-disposition']).toBeUndefined();
    await context.close();
  });

  test('CA-49 — the "Questões" item opens /questions and is the current page', async ({ page }) => {
    const home = new HomePage(page);
    const bankPage = new QuestionBankPage(page);
    await home.open();
    await home.openMenuIfPresent();
    await bankPage.navigationLink('Questões').click();

    await expect(page).toHaveURL('/questions');
    await expect(bankPage.heading).toBeVisible();
    await bankPage.openMenuIfPresent();
    await expect(bankPage.navigationLink('Questões')).toHaveAttribute('aria-current', 'page');
    await expect(bankPage.navigationLink('Início')).not.toHaveAttribute('aria-current');
  });

  test('CA-49 — the item stays current on a sub-route', async ({ page, bank }) => {
    const bankPage = new QuestionBankPage(page);
    await new PaperDetailPage(page).open(bank.finalPaperId);
    await bankPage.openMenuIfPresent();
    await expect(bankPage.navigationLink('Questões')).toHaveAttribute('aria-current', 'page');
  });

  test('CA-42 — keyboard only: the tables take focus and the external link opens on Enter', async ({
    page,
  }) => {
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();

    await bankPage.externalLink.focus();
    expect(await hasFocusIndicator(bankPage.externalLink)).toBe(true);
    await page.keyboard.press('Tab');
    await expect(bankPage.exportLink).toBeFocused();
    expect(await hasFocusIndicator(bankPage.exportLink)).toBe(true);

    await bankPage.coverageRegion.focus();
    await expect(bankPage.coverageRegion).toBeFocused();
    expect(await hasFocusIndicator(bankPage.coverageRegion)).toBe(true);

    const link = bankPage.paperLink(FINAL_AGENCY);
    await link.focus();
    expect(await hasFocusIndicator(link)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/questions\/papers\//);

    await page.goBack();
    await bankPage.externalLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/questions/external');
  });

  test('CA-42, CA-67 — no serious axe violation in both themes', async ({
    page,
    account,
    bank,
  }) => {
    try {
      for (const theme of ['light', 'dark'] as const) {
        await setThemeInDatabase(theme, account.user);
        await page.goto('/questions');
        await expect(new QuestionBankPage(page).heading).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectNoSeriousA11yViolations(page);

        await new PaperDetailPage(page).open(bank.finalPaperId);
        await expect(page.getByRole('heading', { level: 1 })).toContainText(FINAL_AGENCY);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectNoSeriousA11yViolations(page);
      }
    } finally {
      await setThemeInDatabase('system', account.user);
    }
  });

  test('CA-42, CA-67 — 360 px: no sideways page scroll, tables scroll in their own block', async ({
    page,
    bank,
    isMobile,
  }) => {
    test.skip(!isMobile, 'The 360 px layout runs in the mobile project');
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    for (const region of [bankPage.coverageRegion, bankPage.papersRegion]) {
      const overflows = await region.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(overflows).toBe(true);
    }

    await new PaperDetailPage(page).open(bank.finalPaperId);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(FINAL_AGENCY);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  });

  test('CA-42, CA-67 — without JavaScript the page, the detail link and the export link work', async ({
    browser,
    account,
    bank,
  }) => {
    const context = await browser.newContext({
      storageState: account.session,
      javaScriptEnabled: false,
      baseURL: BASE_URL,
    });
    const page = await context.newPage();
    const bankPage = new QuestionBankPage(page);
    await bankPage.open();
    await expect(bankPage.paperRow(FINAL_AGENCY)).toBeVisible();
    await expect(bankPage.exportLink).toHaveAttribute('href', EXPORT_PATH);

    await bankPage.paperLink(FINAL_AGENCY).click();
    await expect(page).toHaveURL(`/questions/papers/${bank.finalPaperId}`);
    await expect(new PaperDetailPage(page).fact('Gabarito')).toContainText('Definitivo');
    await expect(page.getByText('Enunciado fictício anulado')).toBeVisible();
    await context.close();
  });
});
