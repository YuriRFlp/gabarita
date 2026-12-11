import { expect, test as base, type Page } from '@playwright/test';
import {
  MC_TOPIC,
  OTHER_AGENCY_TOPIC,
  TRUE_FALSE_TOPIC,
  purgePracticeBank,
  seedPracticeBank,
} from './data/practice.ts';
import { HomePage } from './pages/HomePage.ts';
import { LoginPage } from './pages/LoginPage.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator } from './support/focus.ts';
import { scrollWidth, smallTouchTargets } from './support/layout.ts';
import { BASE_URL } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import {
  adminClient,
  createDisposableUser,
  deleteDisposableUser,
  type DisposableUser,
} from './support/users.ts';

const NO_SESSION = { cookies: [], origins: [] };
const practicePath = (topic: string) => `/questions/practice?topic=${topic}`;

type Session = Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>;
type Account = { user: DisposableUser; session: Session };

// One user and one login for the file (local Supabase limits sign-ins); answers are cleared per test.
const test = base.extend<object, { account: Account }>({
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
      await adminClient().from('answers').delete().eq('user_id', user.id);
      await deleteDisposableUser(user);
    },
    { scope: 'worker' },
  ],
  storageState: async ({ account }, provide) => {
    await provide(account.session);
  },
});

test.beforeAll(seedPracticeBank);
test.afterAll(purgePracticeBank);
test.beforeEach(async ({ account }) => {
  const { error } = await adminClient().from('answers').delete().eq('user_id', account.user.id);
  if (error) throw error;
});

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const respond = (page: Page) => page.getByRole('button', { name: 'Responder' });
const option = (page: Page, letter: string) =>
  page.getByRole('radio', { name: new RegExp(`Alternativa ${letter}:`) });
const confidence = (page: Page, name: string) => page.getByRole('radio', { name });
// The native radios are visually hidden: the pointer reaches them through their label.
const pickOption = (page: Page, text: string) =>
  page.locator('label').filter({ hasText: text }).click();

test.describe('Journey 2 — practice by topic', () => {
  test('CA-33, CA-36, CA-37 — from the topic to the correction, the next question and the map', async ({
    page,
  }) => {
    await page.goto(`/topics/${MC_TOPIC}`);
    await page.getByRole('link', { name: 'Praticar este assunto' }).click();
    await expect(page).toHaveURL(practicePath(MC_TOPIC));
    await expect(page.getByText('2 questões no filtro · 2 nunca respondidas')).toBeVisible();
    const first = await page.getByText(/Enunciado fictício (um|dois)/).textContent();

    await pickOption(page, 'Alternativa fictícia B');
    await respond(page).click();
    const alert = page.getByRole('main').getByRole('alert');
    await expect(alert).toContainText('Escolha a confiança');
    await expect(alert).toBeFocused();
    await expect(option(page, 'B')).toBeChecked();

    await pickOption(page, 'Certeza');
    await respond(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Acertou' })).toBeVisible();
    await expect(page.getByText('Gabarito: B')).toBeVisible();
    const next = page.getByRole('link', { name: 'Próxima questão' });
    await expect(next).toBeFocused();

    await next.click();
    await expect(page).toHaveURL(practicePath(MC_TOPIC));
    await expect(page.getByText('2 questões no filtro · 1 nunca respondida')).toBeVisible();
    await expect(page.getByText(/Enunciado fictício (um|dois)/)).not.toHaveText(first!);

    await page.goto(`/topics/${MC_TOPIC}`);
    await expect(page.getByText('1 resposta, 1 acerto firme (chutes não contam).')).toBeVisible();
  });

  test('CA-34 — a Certo/Errado item can be left blank', async ({ page }) => {
    await page.goto(practicePath(TRUE_FALSE_TOPIC));
    await expect(heading(page)).toBeVisible();

    await page.getByRole('button', { name: 'Deixar em branco' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Em branco' })).toBeVisible();
    await expect(page.getByText('Gabarito: Certo')).toBeVisible();
    await expect(page.getByText('Gabarito preliminar: pode mudar')).toBeVisible();
  });

  test('CA-49 — "Questões" in the navigation opens the practice and stays current', async ({
    page,
  }) => {
    const home = new HomePage(page);
    await home.open();
    const link = home.navigation.getByRole('link', { name: 'Questões' });

    await home.openMenuIfPresent();
    await link.click();

    await expect(page).toHaveURL('/questions/practice');
    await home.openMenuIfPresent();
    await expect(link).toHaveAttribute('aria-current', 'page');
  });

  test('CA-38, CA-39 — empty filter, widening to other agencies and an invalid parameter', async ({
    page,
  }) => {
    await page.goto(`${practicePath(OTHER_AGENCY_TOPIC)}&layer=nada`);
    await expect(page.getByText('A camada informada não existe')).toBeVisible();
    await expect(page.getByText('Nenhuma questão para este filtro')).toBeVisible();

    await page.getByRole('link', { name: 'Ampliar para outros órgãos' }).click();

    await expect(page).toHaveURL(/layer=all_agencies/);
    await expect(page.getByText('Enunciado fictício de outro órgão.')).toBeVisible();
  });

  test('CA-39, CA-51 — without JavaScript, the error keeps the same question', async ({
    browser,
    account,
  }) => {
    const context = await browser.newContext({
      storageState: account.session,
      javaScriptEnabled: false,
      baseURL: BASE_URL,
    });
    const page = await context.newPage();
    await page.goto(practicePath(MC_TOPIC));
    const statement = await page.getByText(/Enunciado fictício (um|dois)/).textContent();

    await pickOption(page, 'Alternativa fictícia C');
    await respond(page).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Escolha a confiança');
    await expect(page.getByText(/Enunciado fictício (um|dois)/)).toHaveText(statement!);
    await expect(option(page, 'C')).toBeChecked();

    await pickOption(page, 'Dúvida');
    await respond(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Errou' })).toBeVisible();
    await context.close();
  });

  test('CA-51 — keyboard only', async ({ page }) => {
    await page.goto(practicePath(MC_TOPIC));
    await option(page, 'A').focus();
    expect(await hasFocusIndicator(page.locator('label').filter({ has: option(page, 'A') }))).toBe(
      true,
    );
    await page.keyboard.press('ArrowDown');
    await expect(option(page, 'B')).toBeChecked();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(confidence(page, 'Chute')).toBeChecked();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Acertou' })).toBeVisible();
  });

  test('CA-51, CA-52 — no serious axe violation, no sideways scroll and 44 px targets', async ({
    page,
    account,
    isMobile,
  }) => {
    try {
      for (const theme of ['light', 'dark'] as const) {
        await setThemeInDatabase(theme, account.user);
        await page.goto('/questions');
        await expect(page).toHaveURL('/questions/practice');
        await expectNoSeriousA11yViolations(page);

        await page.goto(practicePath(MC_TOPIC));
        await expectNoSeriousA11yViolations(page);
        // Collapsed below 1024 px, always open from there up.
        await expect(page.getByLabel('Assunto')).toBeVisible({ visible: !isMobile });
        if (isMobile) {
          expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
          expect(await smallTouchTargets(page)).toEqual([]);
        }

        await pickOption(page, 'Alternativa fictícia A');
        await pickOption(page, 'Chute');
        await respond(page).click();
        await expect(page.getByRole('status').filter({ hasText: 'Errou' })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        if (isMobile) expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
      }
    } finally {
      await setThemeInDatabase('system', account.user);
    }
  });
});
