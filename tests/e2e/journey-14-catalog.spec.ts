import { expect, test } from '@playwright/test';
import { CatalogPage } from './pages/CatalogPage.ts';
import { HomePage } from './pages/HomePage.ts';
import { TopicMapPage } from './pages/TopicMapPage.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { tabTo } from './support/focus.ts';
import { scrollWidth, smallTouchTargets } from './support/layout.ts';
import { BASE_URL, SESSION_FILE } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import { adminClient } from './support/users.ts';

const EMPTY_FILTERS = '?branch=labor&state=AC&status=authorized&level=technician';

test.describe('Journey 14 — the list of courts', () => {
  test('CA-15 — "Catálogo" in the navigation opens the courts grouped by branch', async ({
    page,
  }) => {
    const home = new HomePage(page);
    const navigation = new TopicMapPage(page);
    const catalog = new CatalogPage(page);
    await home.open();
    await home.openMenuIfPresent();
    await navigation.navigationLink('Catálogo').click();

    await expect(page).toHaveURL('/catalog');
    await expect(catalog.heading).toBeVisible();
    await expect(catalog.meta).toHaveText(/^\d+ tribunais · \d+ concursos · \d+ cargos$/);
    await navigation.openMenuIfPresent();
    await expect(navigation.navigationLink('Catálogo')).toHaveAttribute('aria-current', 'page');
    const labor = page.getByRole('region', { name: 'Justiça do Trabalho' });
    await expect(labor.getByRole('article').first()).toContainText('TRT-1');
    await expect(catalog.card('TRT-3')).toContainText(
      /(Previsto|Autorizado|Banca definida|Edital publicado|Prova realizada|Resultado publicado)/,
    );
    await expect(catalog.card('TRT-3')).toContainText(/\d+ cargos?/);
  });
});

test.describe('Journey 14 — filters', () => {
  for (const javaScriptEnabled of [true, false]) {
    test(`CA-17 — the filters go to the URL ${javaScriptEnabled ? 'with' : 'without'} JavaScript`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        baseURL: BASE_URL,
        storageState: SESSION_FILE,
        javaScriptEnabled,
      });
      const page = await context.newPage();
      const catalog = new CatalogPage(page);
      await catalog.open();
      await catalog.filter('Ramo').selectOption('labor');
      await catalog.filter('UF').selectOption('MG');
      await catalog.filterButton.click();

      await expect(page).toHaveURL(/\/catalog\?branch=labor&state=MG/);
      await expect(catalog.filter('UF')).toHaveValue('MG');
      await expect(page.getByRole('article')).toHaveCount(1);
      await expect(catalog.count).toHaveText(/^Mostrando 1 de \d+ tribunais$/);
      await expect(catalog.card('TRT-3')).toBeVisible();

      await page.getByRole('link', { name: 'Limpar filtros' }).click();
      await expect(page).toHaveURL('/catalog');
      await expect(catalog.filter('Ramo')).toHaveValue('');
      await context.close();
    });
  }

  test('CA-17 — the status filter shows the exam that has the status', async ({ page }) => {
    const catalog = new CatalogPage(page);
    await catalog.open('?branch=labor&state=MG');
    await expect(catalog.card('TRT-3')).not.toContainText('Resultado publicado');

    await catalog.open('?branch=labor&state=MG&status=result_published');
    await expect(catalog.card('TRT-3')).toContainText('Resultado publicado (2022)');
  });

  test('CA-17 — filters without result show the empty state with a way out', async ({ page }) => {
    const catalog = new CatalogPage(page);
    await catalog.open(EMPTY_FILTERS);

    await expect(catalog.emptyState).toBeVisible();
    await catalog.emptyState.getByRole('link', { name: 'Limpar filtros' }).click();
    await expect(page).toHaveURL('/catalog');
  });
});

test.describe('Journey 14 — a court', () => {
  test('CA-18 — /catalog/trt3 shows the court, the exam, its links and its positions', async ({
    page,
  }) => {
    const catalog = new CatalogPage(page);
    await catalog.open();
    await catalog.card('TRT-3').getByRole('link').click();

    await expect(page).toHaveURL('/catalog/trt3');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Tribunal Regional do Trabalho da 3ª Região' }),
    ).toBeVisible();
    const exam = page.getByRole('region', { name: 'Concurso de 2022' });
    await expect(exam).toContainText('Fundação Mariana Resende Costa');
    await expect(exam).toContainText('Resultado publicado');
    await expect(exam.getByRole('link', { name: /^Edital/ })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    const row = exam.getByRole('table').getByRole('row').last();
    await expect(row).toContainText('Analista');
    await expect(row).toContainText('(edital de 2022)');
    await expect(row).toContainText('23/10/2022, manhã');
    await expect(row).toContainText(/Edital próprio: \d+ assuntos cobrados/);
  });

  test('CA-18 — an unknown court shows the Portuguese 404', async ({ page }) => {
    const response = await page.goto('/catalog/inexistente');
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }),
    ).toBeVisible();
  });
});

test.describe('Journey 14 — a court without exam', () => {
  // No court of batch 0 is in this state, so the test brings its own.
  const COURT = 'e2e_no_notice';
  const removeCourt = async () => {
    const { error } = await adminClient().from('courts').delete().eq('id', COURT);
    if (error) throw error;
  };

  test.beforeEach(async () => {
    await removeCourt();
    const { error } = await adminClient()
      .from('courts')
      .insert({
        id: COURT,
        acronym: 'TE2E',
        name: 'Tribunal de Teste sem Edital',
        sphere: 'state',
        branch: 'state',
        seat_state: 'AC',
        seat_city: 'Rio Branco',
        states: ['AC'],
        verified_at: '2026-12-02',
      });
    if (error) throw error;
  });
  test.afterEach(removeCourt);

  test('CA-16 — the list and the detail say that no IT notice is known', async ({ page }) => {
    const catalog = new CatalogPage(page);
    await catalog.open('?state=AC');
    await expect(catalog.card('TE2E')).toContainText('Sem edital de TI conhecido');
    await expect(catalog.card('TE2E')).toContainText('Conferido em 02/12/2026');

    await catalog.card('TE2E').getByRole('link').click();
    await expect(
      page.getByText('Não encontramos edital de TI deste tribunal até 02/12/2026.'),
    ).toBeVisible();
  });
});

test.describe('Journey 14 — keyboard, themes and mobile', () => {
  test('CA-20 — Tab goes through the filters in order and Enter opens a court', async ({
    page,
  }) => {
    const catalog = new CatalogPage(page);
    await catalog.open();
    for (const label of ['Ramo', 'UF', 'Nível', 'Situação'] as const) {
      await tabTo(page, catalog.filter(label));
    }
    await tabTo(page, catalog.filterButton);
    await tabTo(page, page.getByRole('article').first().getByRole('link'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/catalog\/[a-z0-9_]+$/);
  });

  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${theme} theme`, () => {
      test.beforeEach(async () => setThemeInDatabase(theme));
      test.afterEach(async () => setThemeInDatabase('system'));

      for (const path of ['/catalog', `/catalog${EMPTY_FILTERS}`, '/catalog/trt3']) {
        test(`CA-20 — ${path} has no serious or critical violations`, async ({ page }) => {
          await page.goto(path);
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await expectNoSeriousA11yViolations(page);
        });
      }
    });
  }

  test('CA-20 — the position table fits from 768 px up without splitting words', async ({
    page,
  }) => {
    for (const width of [768, 1024, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/catalog/trf4');
      const exam = page.getByRole('region', { name: 'Concurso de 2025' });
      await expect(exam.getByRole('table')).toBeVisible();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(width);
      const level = exam.getByRole('cell', { name: 'Analista', exact: true });
      const lines = await level.evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
  });

  for (const path of ['/catalog', '/catalog/trt3', '/catalog/trf2']) {
    test(`CA-20 — ${path} at 360 px has no sideways scroll and keeps 44 px targets`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
      expect(await smallTouchTargets(page)).toEqual([]);
    });
  }
});

test('negative proof — fails only on mobile', async ({ page, isMobile }) => {
  await page.goto('/catalog');
  expect(isMobile).toBe(false);
});
