import { expect, type Page } from '@playwright/test';
import { addDays, calendarDate, calendarDayStart } from '#factories/calendar';
import { createCard, readCardsOf, readLogsOf } from '#factories/cards';
import { seedTargetExamDate } from './data/exam-weights.ts';
import { createDeck, type Deck } from './data/review.ts';
import { HomePage } from './pages/HomePage.ts';
import { RATING_NAMES, ReviewPage } from './pages/ReviewPage.ts';
import { accountTest, clearStudyData } from './support/account.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator, tabTo } from './support/focus.ts';
import { scrollWidth, smallTouchTargets } from './support/layout.ts';
import { BASE_URL } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import { adminClient } from './support/users.ts';

const FIRST = 'Enunciado fictício do primeiro cartão.';
const SECOND = 'Enunciado fictício do segundo cartão.';
const DAY_MS = 86_400_000;
const STALE_MESSAGE = 'Este cartão já foi avaliado em outra aba ou aparelho.';
const INTERVAL = String.raw`\d+(,\d)? (min|h|dia|dias|mês|meses|ano|anos)`;

const test = accountTest.extend<{ deck: Deck }>({
  deck: async ({ account }, provide) => {
    await clearStudyData(account.user.id);
    const deck = await createDeck(account.user.id);
    await provide(deck);
    await clearStudyData(account.user.id);
    await deck.cleanup();
  },
});

/** Two overdue review cards: FIRST comes before SECOND. */
async function addTwoCards(deck: Deck) {
  const first = await deck.addQuestionCard({ statement: FIRST, dueDaysAgo: 2 });
  const second = await deck.addQuestionCard({ statement: SECOND, dueDaysAgo: 1 });
  return { first, second };
}

async function cardOf(userId: string, cardId: string) {
  const cards = await readCardsOf(adminClient(), userId);
  const card = cards.find((entry) => entry.id === cardId);
  if (!card) throw new Error(`Card ${cardId} not found.`);
  return card;
}

/**
 * Collects the text written into a status region that was already in the page, which is what
 * screen readers announce. Returns the reader of the collected texts.
 */
async function recordAnnouncements(page: Page) {
  await page.addInitScript(() => {
    const texts: string[] = [];
    Object.assign(window, { announcements: texts });
    new MutationObserver((mutations) => {
      for (const { target, addedNodes } of mutations) {
        if (target instanceof Element && target.getAttribute('role') === 'status') {
          for (const node of addedNodes) texts.push(node.textContent ?? '');
        }
      }
    }).observe(document, { subtree: true, childList: true });
  });
  return () => page.evaluate((): unknown => Reflect.get(window, 'announcements'));
}

test.describe('Journey 3 — daily review', () => {
  test('CA-19 — rating "Bom" stores the server state and one log, then shows the next card', async ({
    page,
    account,
    deck,
  }) => {
    const { first, second } = await addTwoCards(deck);
    const review = new ReviewPage(page);
    const announcements = await recordAnnouncements(page);
    await review.open();

    await expect(review.heading).toBeVisible();
    await expect(review.counts).toHaveText('Aprendendo 0 · Para revisar 2 · Novos 0');
    await expect(page.getByText(FIRST)).toBeVisible();
    await expect(page.getByText('Atrasado', { exact: true })).toBeVisible();

    await review.reveal();
    await expect(review.answerTitle).toBeFocused();
    const eventId = await review.eventId();
    const before = Date.now();
    await review.rate('Bom');

    await expect(review.ratedStatus).toHaveText('Nota registrada');
    await expect.poll(announcements).toEqual(['Nota registrada']);
    await expect(review.questionTitle).toBeFocused();
    await expect(page.getByText(SECOND)).toBeVisible();
    await expect(page.getByText(FIRST)).toHaveCount(0);
    await expect(review.answerTitle).toHaveCount(0);
    await expect(review.counts).toHaveText('Aprendendo 0 · Para revisar 1 · Novos 0');

    const logs = await readLogsOf(adminClient(), account.user.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ id: eventId, card_id: first.cardId, rating: 3, state: 2 });
    const reviewedAt = Date.parse(logs[0]!.reviewed_at);
    expect(reviewedAt).toBeGreaterThanOrEqual(before);
    expect(reviewedAt).toBeLessThanOrEqual(Date.now());

    const card = await cardOf(account.user.id, first.cardId);
    expect(card).toMatchObject({ state: 2, reps: 3, lapses: 0 });
    expect(Date.parse(card.last_review!)).toBe(reviewedAt);
    expect(card.stability).toBeGreaterThan(10);
    expect(card.scheduled_days).toBeGreaterThan(1);
    expect(Date.parse(card.due) - reviewedAt).toBe(card.scheduled_days * DAY_MS);
    expect((await cardOf(account.user.id, second.cardId)).reps).toBe(2);

    // The second rating lands on the same address as the first and is announced again.
    await review.reveal();
    await expect(review.answerTitle).toBeFocused();
    await review.rate('Bom');

    await expect(page.getByText('Revisão de hoje concluída.')).toBeVisible();
    await expect(page.getByText(/^Próxima revisão: \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible();
    await expect(review.ratedStatus).toHaveText('Nota registrada');
    await expect(review.queueTitle).toBeFocused();
    expect(await readLogsOf(adminClient(), account.user.id)).toHaveLength(2);
  });

  test('CA-19 — a card rated in another tab shows the conflict next to the following card and writes nothing', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const { first } = await addTwoCards(deck);
    const review = new ReviewPage(page);
    await review.open();
    await review.reveal();
    await expect(review.answerTitle).toBeFocused();

    const otherTab = await context.newPage();
    const other = new ReviewPage(otherTab);
    await other.open();
    await other.reveal();
    await expect(other.answerTitle).toBeFocused();

    await review.rate('Bom');
    await expect(review.ratedStatus).toHaveText('Nota registrada');
    const rated = await cardOf(account.user.id, first.cardId);

    await other.rate('Errei');

    await expect(other.alert).toContainText(STALE_MESSAGE);
    await expect(other.alert).toBeFocused();
    await expect(otherTab.getByText(SECOND)).toBeVisible();
    await expect(otherTab.getByText(FIRST)).toHaveCount(0);
    await expect(other.revealLink).toBeVisible();
    await expect(other.ratedStatus).toHaveCount(0);
    for (const theme of ['light', 'dark'] as const) {
      await otherTab.evaluate((value) => {
        document.documentElement.setAttribute('data-theme', value);
      }, theme);
      await expectNoSeriousA11yViolations(otherTab);
    }

    expect(await readLogsOf(adminClient(), account.user.id)).toHaveLength(1);
    expect(await cardOf(account.user.id, first.cardId)).toEqual(rated);
  });

  test('CA-29 — front read only; the back shows the key, the commentary, the last answer and four intervals', async ({
    page,
    deck,
  }) => {
    const { questionId } = await deck.addQuestionCard({
      statement: FIRST,
      baseText: 'Texto-base fictício da revisão.',
      commentary: 'Comentário fictício da revisão.',
    });
    await deck.addWrongAnswer(questionId);
    const review = new ReviewPage(page);
    await review.open();

    await expect(
      page.getByText(
        'Fundação Mariana Resende Costa · TRT-99 · 2024 · questão 1 · Múltipla escolha',
      ),
    ).toBeVisible();
    await expect(page.getByText('Texto-base fictício da revisão.')).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();
    for (const letter of ['A', 'B', 'C', 'D', 'E']) {
      await expect(page.getByText(`Alternativa fictícia ${letter}`)).toBeVisible();
    }
    await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0);
    await expect(page.getByText(/Gabarito/)).toHaveCount(0);
    await expect(page.getByText('Comentário fictício da revisão.')).toHaveCount(0);
    await expect(review.ratingGroup).toHaveCount(0);

    await review.reveal();

    await expect(review.answerTitle).toBeFocused();
    await expect(review.back.getByText('Gabarito: B')).toBeVisible();
    const key = page.getByRole('listitem').filter({ hasText: 'Alternativa fictícia B' });
    await expect(key).toContainText('Gabarito');
    await expect(key.locator('svg').first()).toBeAttached();
    await expect(review.back.getByText('Comentário fictício da revisão.')).toBeVisible();
    await expect(review.back.getByText('Comentário gerado por IA')).toBeVisible();
    await expect(
      review.back.getByText('Sua última resposta: D, errada, com dúvida, em 12/12/2026'),
    ).toBeVisible();
    await expect(review.ratingGroup.getByRole('button')).toHaveCount(4);
    for (const name of RATING_NAMES) {
      await expect(review.ratingButton(name)).toHaveText(new RegExp(`^${name} · ${INTERVAL}$`));
    }
  });

  test('CA-29 — a concept card shows the front, then the back with the same four ratings', async ({
    page,
    account,
    deck,
  }) => {
    const cardId = await deck.addConceptCard('Frente fictícia', 'Verso fictício');
    const review = new ReviewPage(page);
    await review.open();

    await expect(review.conceptTitle).toBeVisible();
    await expect(page.getByText('Frente fictícia')).toBeVisible();
    await expect(page.getByText('Verso fictício', { exact: true })).toHaveCount(0);

    await review.reveal();

    await expect(review.answerTitle).toBeFocused();
    await expect(review.back.getByText('Verso fictício', { exact: true })).toBeVisible();
    await expect(review.ratingGroup.getByRole('button')).toHaveCount(4);

    await review.rate('Fácil');
    await expect(page.getByText('Revisão de hoje concluída.')).toBeVisible();
    const logs = await readLogsOf(adminClient(), account.user.id);
    expect(logs.map((log) => [log.card_id, log.rating])).toEqual([[cardId, 4]]);
  });

  test('CA-29 — without JavaScript, the answer is shown and the rating is stored', async ({
    browser,
    account,
    deck,
  }) => {
    const { first } = await addTwoCards(deck);
    const context = await browser.newContext({
      storageState: account.session,
      javaScriptEnabled: false,
      baseURL: BASE_URL,
    });
    try {
      const page = await context.newPage();
      const review = new ReviewPage(page);
      await review.open();
      await expect(page.getByText(FIRST)).toBeVisible();

      await review.reveal();
      await expect(review.back.getByText('Gabarito: B')).toBeVisible();
      const eventId = await review.eventId();
      await review.rate('Bom');

      await expect(page).toHaveURL('/review?rated=1');
      await expect(page.getByText(SECOND)).toBeVisible();
      await expect(review.revealLink).toBeVisible();
      const logs = await readLogsOf(adminClient(), account.user.id);
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ id: eventId, card_id: first.cardId, rating: 3 });
    } finally {
      await context.close();
    }
  });

  test('CA-31 — without any card, the queue explains where cards come from', async ({
    page,
    account,
  }) => {
    await clearStudyData(account.user.id);
    const review = new ReviewPage(page);
    await review.open();

    await expect(page.getByText('Você ainda não tem cartões.')).toBeVisible();
    await expect(
      page.getByText('Eles nascem dos erros, chutes e dúvidas da prática.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Ir para a prática' }).click();
    await expect(page).toHaveURL('/questions/practice');
  });

  test('CA-32 — the side bar has "Revisão" between "Questões" and "Configurações" and the page has one h1', async ({
    page,
    account,
  }) => {
    await clearStudyData(account.user.id);
    const home = new HomePage(page);
    await home.open();
    await home.openMenuIfPresent();
    await expect(home.navigation.getByRole('link')).toHaveText([
      'Início',
      'Mapa do edital',
      'Catálogo',
      'Questões',
      'Revisão',
    ]);
    const link = home.navigation.getByRole('link', { name: 'Revisão' });
    await expect(link.locator('svg[aria-hidden="true"]')).toHaveCount(1);

    await link.click();

    await expect(page).toHaveURL('/review');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Revisão']);
    await home.openMenuIfPresent();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(home.settingsLink).toBeVisible();
  });

  test('CA-32 — keyboard only: Tab to "Mostrar resposta", Enter, Tab to the rating, Enter', async ({
    page,
    account,
    deck,
  }) => {
    const { first } = await addTwoCards(deck);
    const review = new ReviewPage(page);
    await review.open();

    await tabTo(page, review.revealLink);
    await page.keyboard.press('Enter');

    await expect(review.answerTitle).toBeFocused();
    expect(await hasFocusIndicator(review.answerTitle)).toBe(true);
    await tabTo(page, review.ratingButton('Bom'));
    await page.keyboard.press('Enter');

    await expect(review.ratedStatus).toHaveText('Nota registrada');
    await expect(review.questionTitle).toBeFocused();
    await expect(page.getByText(SECOND)).toBeVisible();
    const logs = await readLogsOf(adminClient(), account.user.id);
    expect(logs.map((log) => [log.card_id, log.rating])).toEqual([[first.cardId, 3]]);

    await tabTo(page, review.revealLink);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`CA-32 — ${theme} theme: no serious axe violation, no sideways scroll and the rating grid`, async ({
      page,
      account,
      deck,
      isMobile,
    }) => {
      const expectLayout = async () => {
        if (!isMobile) return;
        expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
        expect(await smallTouchTargets(page)).toEqual([]);
      };
      // A fenced block, to check that the card does not widen a 360 px screen.
      const code =
        '\n\n```\nenunciado_ficticio --opcao-muito-longa=valor --outra-opcao-muito-longa=outro-valor\n```';
      try {
        await setThemeInDatabase(theme, account.user);
        await clearStudyData(account.user.id);
        const review = new ReviewPage(page);

        await review.open();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.getByText('Você ainda não tem cartões.')).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expectLayout();

        await deck.addQuestionCard({
          statement: `${FIRST}${code}`,
          commentary: 'Comentário fictício da revisão.',
        });
        await review.open();
        await expect(review.revealLink).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expectLayout();

        await review.reveal();
        await expect(review.answerTitle).toBeFocused();
        await expectNoSeriousA11yViolations(page);
        await expectLayout();

        const boxes = [];
        for (const name of RATING_NAMES) {
          const box = await review.ratingButton(name).boundingBox();
          if (!box) throw new Error(`No box for ${name}.`);
          boxes.push(box);
        }
        for (const box of boxes) {
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
        const [again, hard, good, easy] = boxes.map(({ x, y }) => ({
          x: Math.round(x),
          y: Math.round(y),
        }));
        if (isMobile) {
          // 2 x 2: "Errei" and "Difícil" above "Bom" and "Fácil".
          expect(hard!.y).toBe(again!.y);
          expect(easy!.y).toBe(good!.y);
          expect(good!.y).toBeGreaterThan(again!.y);
          expect(good!.x).toBe(again!.x);
          expect(easy!.x).toBe(hard!.x);
          expect(hard!.x).toBeGreaterThan(again!.x);
        } else {
          expect(new Set([again!.y, hard!.y, good!.y, easy!.y]).size).toBe(1);
        }

        await review.rate('Bom');
        await expect(page.getByText('Revisão de hoje concluída.')).toBeVisible();
        await expect(review.queueTitle).toBeFocused();
        await expectNoSeriousA11yViolations(page);
        await expectLayout();
      } finally {
        await setThemeInDatabase('system', account.user);
      }
    });
  }

  test('CA-26 — opening /review pulls a card due after the exam into the days that are left', async ({
    page,
    account,
  }) => {
    const userId = account.user.id;
    const admin = adminClient();
    await clearStudyData(userId);
    const today = calendarDate(new Date());
    const tomorrow = addDays(today, 1);
    try {
      await seedTargetExamDate(userId, addDays(today, 3));
      const cardId = await createCard(admin, userId, {
        front: 'Frente fictícia',
        back: 'Verso fictício',
        due: new Date(Date.now() + 60 * DAY_MS).toISOString(),
        last_review: new Date(Date.now() - 40 * DAY_MS).toISOString(),
      });
      const before = await cardOf(userId, cardId);
      const review = new ReviewPage(page);

      await review.open();

      await expect(page.getByText('Revisão de hoje concluída.')).toBeVisible();
      const shown = tomorrow.split('-').reverse().join('/');
      await expect(page.getByText(`Próxima revisão: ${shown}.`)).toBeVisible();
      const pulled = await cardOf(userId, cardId);
      expect(Date.parse(pulled.due)).toBe(calendarDayStart(tomorrow).getTime());
      expect({ ...pulled, due: before.due, updated_at: null }).toEqual({
        ...before,
        updated_at: null,
      });
      expect(await readLogsOf(admin, userId)).toHaveLength(0);

      await review.open();
      await expect(page.getByText(`Próxima revisão: ${shown}.`)).toBeVisible();
      expect((await cardOf(userId, cardId)).due).toBe(pulled.due);
    } finally {
      // The account is shared by the tests of this file: the date must not reach the others.
      await seedTargetExamDate(userId, null);
      await clearStudyData(userId);
    }
  });
});
