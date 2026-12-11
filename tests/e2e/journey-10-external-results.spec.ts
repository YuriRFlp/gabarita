import { expect, test as base, type Page } from '@playwright/test';
import { HomePage } from './pages/HomePage.ts';
import { LoginPage } from './pages/LoginPage.ts';
import { TopicMapPage } from './pages/TopicMapPage.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator } from './support/focus.ts';
import { scrollWidth } from './support/layout.ts';
import { BASE_URL } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import {
  adminClient,
  createDisposableUser,
  deleteDisposableUser,
  type DisposableUser,
} from './support/users.ts';

const NO_SESSION = { cookies: [], origins: [] };
const TOPIC = 'banco_dados';
const TOPIC_NAME = 'Banco de dados e SQL';
const EXTERNAL_PATH = '/questions/external';

type Session = Awaited<ReturnType<import('@playwright/test').BrowserContext['storageState']>>;
type Account = { user: DisposableUser; session: Session };

// One user and one login for the file (local Supabase limits sign-ins); results are cleared per test.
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
      await clearResults(user);
      await deleteDisposableUser(user);
    },
    { scope: 'worker' },
  ],
  storageState: async ({ account }, provide) => {
    await provide(account.session);
  },
});

async function clearResults(user: DisposableUser) {
  const { error } = await adminClient().from('external_results').delete().eq('user_id', user.id);
  if (error) throw error;
}

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

async function insertResult(user: DisposableUser, questionCount = 20) {
  const { error } = await adminClient().from('external_results').insert({
    user_id: user.id,
    topic_id: TOPIC,
    exam_board_id: 'fcc',
    platform: 'Plataforma X',
    question_count: questionCount,
    correct_count: 15,
    guessed_correct_count: 3,
    answered_on: today(),
  });
  if (error) throw error;
}

async function resultRows(user: DisposableUser): Promise<number> {
  const { count, error } = await adminClient()
    .from('external_results')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id);
  if (error) throw error;
  return count ?? 0;
}

test.beforeEach(async ({ account }) => {
  await clearResults(account.user);
});

const volume = (page: Page, label: string) =>
  page.locator('.gb-volume__window').filter({ hasText: label });
const deleteLink = (page: Page) => page.getByRole('link', { name: /^Excluir lançamento de/ });

async function fillForm(page: Page, values: { count: string; correct: string; guessed: string }) {
  await page.getByLabel('Assunto').selectOption(TOPIC);
  await page.getByLabel('Banca').selectOption('fcc');
  await page.getByLabel('Plataforma (opcional)').fill('Plataforma X');
  await page.getByLabel('Questões resolvidas').fill(values.count);
  await page.getByLabel('Acertos', { exact: true }).fill(values.correct);
  await page.getByLabel('Dos acertos, quantos foram no chute').fill(values.guessed);
  await page.getByLabel('Resolvidas em').fill(today());
}

const submit = (page: Page) => page.getByRole('button', { name: 'Registrar resultado' });

async function masteryOf(page: Page): Promise<string> {
  const topicMap = new TopicMapPage(page);
  await topicMap.open();
  const row = topicMap.listRow(TOPIC_NAME);
  await expect(row).toBeVisible();
  return row.innerText();
}

test.describe('Journey 10 — external results', () => {
  test('CA-59 — the topic detail links to the form with the topic filled in, and the list starts empty', async ({
    page,
  }) => {
    await page.goto(`/topics/${TOPIC}`);
    await page.getByRole('link', { name: 'Lançar resultado externo' }).click();

    await expect(page).toHaveURL(`${EXTERNAL_PATH}?topic=${TOPIC}`);
    await expect(page.getByLabel('Assunto')).toHaveValue(TOPIC);
    await expect(page.getByText('Nenhum resultado externo lançado')).toBeVisible();
  });

  test('CA-55, CA-56 — record a result: message, volume, list and mastery change', async ({
    page,
    account,
  }) => {
    const before = await masteryOf(page);
    expect(before).toContain('Sem respostas');

    await page.goto(`${EXTERNAL_PATH}?topic=${TOPIC}`);
    await expect(volume(page, 'Últimos 7 dias')).toContainText('0 questões');
    await fillForm(page, { count: '20', correct: '15', guessed: '3' });
    await submit(page).click();

    await expect(
      page.getByText('Resultado registrado: 20 questões de Banco de dados'),
    ).toBeVisible();
    await expect(volume(page, 'Últimos 7 dias')).toContainText('20 questões');
    await expect(volume(page, 'Últimos 7 dias')).toContainText('20 externas');
    await expect(volume(page, 'Últimos 30 dias')).toContainText('20 questões');
    const row = page.getByRole('region', { name: 'Tabela de lançamentos' }).getByRole('row').nth(1);
    await expect(row).toContainText(TOPIC_NAME);
    await expect(row).toContainText('Plataforma X');
    await expect(row).toContainText('20');
    await expect(row).toContainText('15');

    expect(await resultRows(account.user)).toBe(1);
    const after = await masteryOf(page);
    expect(after).not.toContain('Sem respostas');
    expect(after).not.toEqual(before);
  });

  test('CA-55 — an invalid form shows the error, keeps the values and saves nothing', async ({
    page,
    account,
  }) => {
    await page.goto(EXTERNAL_PATH);
    await fillForm(page, { count: '10', correct: '15', guessed: '0' });
    await submit(page).click();

    const alert = page.getByRole('main').getByRole('alert').first();
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();
    await expect(page.getByLabel('Questões resolvidas')).toHaveValue('10');
    await expect(page.getByLabel('Acertos', { exact: true })).toHaveValue('15');
    await expect(page.getByLabel('Plataforma (opcional)')).toHaveValue('Plataforma X');
    expect(await resultRows(account.user)).toBe(0);
    await expect(page.getByText('Nenhum resultado externo lançado')).toBeVisible();
  });

  test('CA-55 — without JavaScript, the error keeps the values and a valid form records', async ({
    browser,
    account,
  }) => {
    const context = await browser.newContext({
      storageState: account.session,
      javaScriptEnabled: false,
      baseURL: BASE_URL,
    });
    const page = await context.newPage();
    await page.goto(EXTERNAL_PATH);
    await fillForm(page, { count: '10', correct: '15', guessed: '0' });
    await submit(page).click();

    await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
    await expect(page.getByLabel('Acertos', { exact: true })).toHaveValue('15');
    expect(await resultRows(account.user)).toBe(0);

    await page.getByLabel('Acertos', { exact: true }).fill('8');
    await submit(page).click();
    await expect(
      page.getByText('Resultado registrado: 10 questões de Banco de dados'),
    ).toBeVisible();
    expect(await resultRows(account.user)).toBe(1);
    await context.close();
  });

  test('CA-60 — delete asks for confirmation on the page; Cancel keeps the result', async ({
    page,
    account,
  }) => {
    await insertResult(account.user);
    await page.goto(EXTERNAL_PATH);
    await expect(volume(page, 'Últimos 7 dias')).toContainText('20 questões');

    await deleteLink(page).click();
    await expect(page).toHaveURL(/confirm=delete/);
    await expect(
      page.getByText(/Excluir o lançamento de .*20 questões de Banco de dados/),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(EXTERNAL_PATH);
    await expect(deleteLink(page)).toBeVisible();
    expect(await resultRows(account.user)).toBe(1);

    await deleteLink(page).click();
    await page.getByRole('button', { name: 'Excluir lançamento' }).click();

    await expect(page.getByText('Lançamento excluído')).toBeVisible();
    await expect(page.getByText('Nenhum resultado externo lançado')).toBeVisible();
    await expect(volume(page, 'Últimos 7 dias')).toContainText('0 questões');
    await expect(volume(page, 'Últimos 30 dias')).toContainText('0 questões');
    expect(await resultRows(account.user)).toBe(0);
  });

  test('CA-55 — keyboard only: focus indicator and submit with Enter', async ({
    page,
    account,
  }) => {
    await page.goto(`${EXTERNAL_PATH}?topic=${TOPIC}`);
    const count = page.getByLabel('Questões resolvidas');
    await count.focus();
    expect(await hasFocusIndicator(count)).toBe(true);
    await page.keyboard.type('5');
    await page.keyboard.press('Tab');
    await page.keyboard.type('4');
    await page.keyboard.press('Enter');

    await expect(
      page.getByText('Resultado registrado: 5 questões de Banco de dados'),
    ).toBeVisible();
    expect(await resultRows(account.user)).toBe(1);
  });

  test('CA-55, CA-60 — no serious axe violation in both themes, no sideways page scroll', async ({
    page,
    account,
    isMobile,
  }) => {
    await insertResult(account.user);
    try {
      for (const theme of ['light', 'dark'] as const) {
        await setThemeInDatabase(theme, account.user);
        await page.goto(EXTERNAL_PATH);
        await expect(
          page.getByRole('heading', { level: 1, name: 'Resultados externos' }),
        ).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectNoSeriousA11yViolations(page);

        await deleteLink(page).click();
        await expect(page.getByRole('button', { name: 'Excluir lançamento' })).toBeVisible();
        await expectNoSeriousA11yViolations(page);

        if (isMobile) {
          await page.goto(EXTERNAL_PATH);
          expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
          const region = page.getByRole('region', { name: 'Tabela de lançamentos' });
          const overflows = await region.evaluate((el) => el.scrollWidth > el.clientWidth);
          expect(overflows).toBe(true);
        }
      }
    } finally {
      await setThemeInDatabase('system', account.user);
    }
  });
});
