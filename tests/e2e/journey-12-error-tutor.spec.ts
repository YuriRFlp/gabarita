import { expect, type Page } from '@playwright/test';
import { calendarDate } from '#factories/calendar';
import { readCardsOf } from '#factories/cards';
import {
  createTutorQuestions,
  deleteTutorQuestions,
  insertAnswers,
  k1For,
  type TutorQuestions,
} from '#factories/error-tutoring-db';
import { ErrorTutorPage, TUTOR_PATH } from './pages/ErrorTutorPage.ts';
import { ReviewPage } from './pages/ReviewPage.ts';
import { accountTest, clearStudyData } from './support/account.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator, tabTo } from './support/focus.ts';
import { scrollWidth, smallTouchTargets } from './support/layout.ts';
import { BASE_URL } from './support/session.ts';
import { setThemeInDatabase } from './support/theme.ts';
import { adminClient } from './support/users.ts';

const Q1_CARD = 'Qual forma normal elimina dependências parciais?';
const Q1_OTHER_CARD = 'O que exige a primeira forma normal?';
const Q2_CARD = 'O que diz o princípio do menor privilégio?';
const MINUTE_MS = 60_000;

type Tutor = TutorQuestions & {
  /** Q1 wrong, Q2 right by guess, newest first: the pack order is Q1, Q2. */
  answerIds: { q1: string; q2: string };
};

async function clearTutorData(userId: string) {
  const { error } = await adminClient().from('ai_requests').delete().eq('user_id', userId);
  if (error) throw error;
  await clearStudyData(userId);
}

const test = accountTest.extend<{ tutor: Tutor }>({
  tutor: async ({ account }, provide) => {
    const admin = adminClient();
    await clearTutorData(account.user.id);
    const questions = await createTutorQuestions(admin);
    const [q1, q2] = await insertAnswers(admin, account.user.id, [
      {
        questionId: questions.q1,
        answer: 'B',
        correct: false,
        confidence: 'certain',
        answeredAt: new Date(Date.now() - MINUTE_MS),
      },
      {
        questionId: questions.q2,
        answer: 'C',
        correct: true,
        confidence: 'guess',
        answeredAt: new Date(Date.now() - 2 * MINUTE_MS),
      },
    ]);
    await provide({ ...questions, answerIds: { q1: q1!, q2: q2! } });
    await clearTutorData(account.user.id);
    await deleteTutorQuestions(admin, questions);
  },
});

/** A third candidate, wrong and older than the others: Q3, which K1 marks as maybe outdated. */
async function answerQ3(userId: string, tutor: Tutor) {
  await insertAnswers(adminClient(), userId, [
    {
      questionId: tutor.q3,
      answer: 'D',
      correct: false,
      confidence: 'doubt',
      answeredAt: new Date(Date.now() - 3 * MINUTE_MS),
    },
  ]);
}

/** K1 of the questions of the pack only, fenced as Claude often returns it (CA-5). */
function response(tutor: Tutor, orders: number[] = [1, 2]): string {
  const k1 = k1For(tutor);
  const items = k1.items.filter((_, index) => orders.includes(index + 1));
  return ['```json', JSON.stringify({ ...k1, items }, null, 2), '```'].join('\n');
}

async function requestsOf(userId: string) {
  const { data, error } = await adminClient().from('ai_requests').select('*').eq('user_id', userId);
  if (error) throw error;
  return data;
}

const practicePath = (answerId: string) =>
  `/questions/practice?topic=banco_dados&answer=${answerId}`;

/** From the selection with Q1 and Q2 to the open request page. */
async function generatePack(tutorPage: ErrorTutorPage, tutor: Tutor) {
  await tutorPage.open();
  await tutorPage.questionLabel(tutor.q1).click();
  await tutorPage.questionLabel(tutor.q2).click();
  await expect(tutorPage.counter).toHaveText('2 de 10 escolhidas');
  await tutorPage.generateButton.click();
  await expect(tutorPage.requestHeading).toBeVisible();
}

async function check(tutorPage: ErrorTutorPage, raw: string) {
  await tutorPage.response.fill(raw);
  await tutorPage.checkButton.click();
}

test.describe('Journey 12 — error tutor', () => {
  // Several server round trips per test on a slow machine.
  test.describe.configure({ timeout: 90_000 });

  test('CA-24 — from the correction to the imported cards in the review', async ({
    page,
    account,
    tutor,
  }) => {
    const userId = account.user.id;
    const tutorPage = new ErrorTutorPage(page);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.goto(practicePath(tutor.answerIds.q1));
    await expect(page.getByRole('status').filter({ hasText: 'Errou' })).toBeVisible();
    await page.getByRole('link', { name: 'Explicar com o tutor' }).click();

    await expect(page).toHaveURL(`${TUTOR_PATH}?q=${tutor.q1}`);
    await expect(tutorPage.heading).toBeVisible();
    await expect(tutorPage.question(tutor.q1)).toBeChecked();
    await expect(tutorPage.question(tutor.q2)).not.toBeChecked();
    await expect(tutorPage.counter).toHaveText('1 de 10 escolhidas');
    await expect(page.getByText('Errou', { exact: true })).toBeVisible();
    await expect(page.getByText('Acertou no chute', { exact: true })).toBeVisible();

    await tutorPage.questionLabel(tutor.q2).click();
    await expect(tutorPage.counter).toHaveText('2 de 10 escolhidas');
    await tutorPage.generateButton.click();

    await expect(tutorPage.requestHeading).toBeVisible();
    await expect(page).toHaveURL(/\/questions\/tutor\/[0-9a-f-]{36}$/);
    await expect(tutorPage.pack).toContainText(tutor.q1);
    await expect(tutorPage.pack).toContainText(tutor.q2);
    await expect(tutorPage.pack).not.toContainText(tutor.q3);
    await expect(tutorPage.pack).not.toContainText(account.user.email);
    await expect(tutorPage.pack).not.toContainText(userId);
    const [request] = await requestsOf(userId);
    expect(request).toMatchObject({
      type: 'error_tutoring',
      mode: 'manual',
      status: 'awaiting_response',
    });
    expect(request!.reference).toMatchObject({
      skill: 'error-tutor',
      question_ids: [tutor.q1, tutor.q2],
      answer_ids: [tutor.answerIds.q1, tutor.answerIds.q2],
    });

    await tutorPage.copyButton.click();
    await expect(page.getByRole('status').filter({ hasText: 'Copiado' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(request!.prompt);

    await check(tutorPage, response(tutor));

    await expect(tutorPage.item(1)).toHaveAttribute('open', '');
    await expect(tutorPage.item(2)).not.toHaveAttribute('open');
    await expect(tutorPage.item(1).getByText('C: Correta')).toBeVisible();
    await expect(tutorPage.item(1).getByText('B: Errada')).toBeVisible();
    await expect(tutorPage.importButton).toHaveText('Importar 3 cartões');
    await tutorPage.summary(2).click();
    await expect(
      tutorPage.item(2).getByText('Fonte não confirmada', { exact: true }),
    ).toBeVisible();
    await expect(tutorPage.card(Q2_CARD)).toBeChecked();
    expect(await readCardsOf(adminClient(), userId)).toEqual([]);

    await tutorPage.cardLabel(Q1_OTHER_CARD).click();
    await expect(tutorPage.card(Q1_OTHER_CARD)).not.toBeChecked();
    await expect(tutorPage.importButton).toHaveText('Importar 2 cartões');
    await tutorPage.importButton.click();

    await expect(tutorPage.created('2 cartões criados')).toBeVisible();
    await expect(tutorPage.created('2 cartões criados')).toBeFocused();
    const cards = await readCardsOf(adminClient(), userId);
    expect(cards.map((card) => card.front).sort()).toEqual([Q2_CARD, Q1_CARD].sort());
    for (const card of cards) {
      expect(card).toMatchObject({
        type: 'concept',
        source: 'ai_manual',
        question_id: null,
        state: 0,
      });
    }
    expect((await requestsOf(userId))[0]!.status).toBe('imported');

    await tutorPage.reviewLink.click();

    // Opening the review also creates the question cards of the two factory answers (SPEC-023).
    const review = new ReviewPage(page);
    await expect(page).toHaveURL('/review');
    await expect(review.counts).toHaveText('Aprendendo 0 · Para revisar 0 · Novos 4');
    const inQueue = await readCardsOf(adminClient(), userId);
    expect(inQueue.map((card) => card.type).sort()).toEqual([
      'concept',
      'concept',
      'question',
      'question',
    ]);
    // The imported cards are older than those, so one of them opens the queue.
    await expect(page.getByText(Q1_CARD)).toBeVisible();
    await review.reveal();
    await expect(
      review.back.getByText(
        'A segunda forma normal (2FN). (Fonte: Livro Fictício de Bancos, cap. 3)',
      ),
    ).toBeVisible();
  });

  test('CA-21, CA-22 — after importing, the explanation is read only and the questions leave the selection', async ({
    page,
    tutor,
  }) => {
    const tutorPage = new ErrorTutorPage(page);
    await generatePack(tutorPage, tutor);
    const requestUrl = page.url();
    await check(tutorPage, response(tutor));
    await tutorPage.importButton.click();
    await expect(tutorPage.created('3 cartões criados')).toBeVisible();

    await page.reload();

    await expect(page.getByText(/^Tutoria importada em \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible();
    await expect(tutorPage.item(1)).toContainText(
      'A segunda forma normal exige que nenhum atributo dependa de parte da chave.',
    );
    await expect(tutorPage.importButton).toHaveCount(0);
    await expect(tutorPage.response).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0);

    await tutorPage.backLink.click();
    await expect(tutorPage.heading).toBeVisible();
    await expect(page.getByText('Nada para explicar nos últimos 30 dias')).toBeVisible();
    await expect(page.getByRole('link', { name: /^Tutoria de / })).toHaveAttribute(
      'href',
      new URL(requestUrl).pathname,
    );

    await tutorPage.open(`?q=${tutor.q1}`);
    await expect(page.getByText(/^Esta questão já foi explicada em /)).toBeVisible();
    await page.getByRole('link', { name: 'Ver a tutoria' }).click();
    await expect(page).toHaveURL(requestUrl);
  });

  test('CA-14 — an invalid response lists every problem, keeps the text and can be replaced', async ({
    page,
    account,
    tutor,
  }) => {
    const tutorPage = new ErrorTutorPage(page);
    await generatePack(tutorPage, tutor);

    await check(tutorPage, 'isto não é JSON');
    await expect(tutorPage.alert).toContainText('A resposta do Claude tem problemas.');
    await expect(tutorPage.alert).toBeFocused();
    await expect(tutorPage.response).toHaveValue('isto não é JSON');

    // Only Q1 answered: the pack's second question has no item.
    await check(tutorPage, response(tutor, [1]));
    await expect(tutorPage.alert).toContainText('Questão 2');
    await expect(tutorPage.importButton).toHaveCount(0);

    await check(tutorPage, response(tutor));
    await expect(tutorPage.importButton).toHaveText('Importar 3 cartões');
    await expect(tutorPage.alert).toHaveCount(0);
    expect(await readCardsOf(adminClient(), account.user.id)).toEqual([]);
  });

  test('CA-18 — discarding asks first, and the questions come back to the selection', async ({
    page,
    account,
    tutor,
  }) => {
    const tutorPage = new ErrorTutorPage(page);
    await generatePack(tutorPage, tutor);
    await check(tutorPage, response(tutor));
    // The button moves into the preview when it arrives: wait before using it.
    await expect(tutorPage.importButton).toBeVisible();

    await tutorPage.discardButton.click();
    await expect(tutorPage.discardDialog).toBeVisible();
    await tutorPage.discardDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(tutorPage.discardDialog).toBeHidden();
    await expect(tutorPage.discardButton).toBeFocused();
    expect((await requestsOf(account.user.id))[0]!.status).toBe('awaiting_response');

    await tutorPage.discardButton.click();
    await tutorPage.discardDialog.getByRole('button', { name: 'Descartar tutoria' }).click();

    await expect(tutorPage.discarded).toBeVisible();
    expect((await requestsOf(account.user.id))[0]!.status).toBe('discarded');
    expect(await readCardsOf(adminClient(), account.user.id)).toEqual([]);
    await page.getByRole('link', { name: 'Escolher outras questões' }).click();
    await expect(tutorPage.question(tutor.q1)).toBeVisible();
    await expect(tutorPage.question(tutor.q2)).toBeVisible();
  });

  test('CA-20 — a possibly outdated question has no card and offers the snippet for the exam file', async ({
    page,
    account,
    tutor,
  }) => {
    await answerQ3(account.user.id, tutor);
    const tutorPage = new ErrorTutorPage(page);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await tutorPage.open();
    for (const id of [tutor.q1, tutor.q2, tutor.q3]) await tutorPage.questionLabel(id).click();
    await tutorPage.generateButton.click();
    await expect(tutorPage.requestHeading).toBeVisible();
    await check(tutorPage, response(tutor, [1, 2, 3]));

    await tutorPage.summary(3).click();
    const item = tutorPage.item(3);
    await expect(item).toContainText(
      'Possivelmente desatualizada: A NF 1:2010 foi revista e mudou os processos. · substituída por NF 1:2019',
    );
    await expect(item).toContainText('Nenhum cartão será criado para esta questão');
    await expect(item).toContainText('A IA não indicou fonte');
    await expect(item.getByRole('checkbox')).toHaveCount(0);
    const snippet = item.getByRole('region', { name: 'Trecho para o arquivo da prova, questão 3' });
    for (const text of [tutor.sourceKey, '40', calendarDate(new Date())]) {
      await expect(snippet).toContainText(text);
    }
    await item.getByRole('button', { name: 'Copiar para o arquivo da prova' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copiado' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(tutor.sourceKey);

    await tutorPage.importButton.click();
    await expect(tutorPage.created('3 cartões criados')).toBeVisible();
  });

  test('CA-23 — keyboard only, from the selection to the import and the discard dialog', async ({
    page,
    account,
    tutor,
  }) => {
    const tutorPage = new ErrorTutorPage(page);
    await tutorPage.open();

    await tutorPage.question(tutor.q1).focus();
    await page.keyboard.press('Space');
    await expect(tutorPage.question(tutor.q1)).toBeChecked();
    await tabTo(page, tutorPage.question(tutor.q2));
    await page.keyboard.press('Space');
    await expect(tutorPage.counter).toHaveText('2 de 10 escolhidas');
    await tabTo(page, tutorPage.generateButton);
    await page.keyboard.press('Enter');

    await expect(tutorPage.requestHeading).toBeVisible();
    await tutorPage.pack.focus();
    expect(await hasFocusIndicator(tutorPage.pack)).toBe(true);
    await tabTo(page, tutorPage.copyButton);
    await tabTo(page, tutorPage.response);
    await page.keyboard.insertText(response(tutor));
    await tabTo(page, tutorPage.checkButton);
    await page.keyboard.press('Enter');

    await expect(tutorPage.importButton).toBeVisible();
    await tabTo(page, tutorPage.summary(1));
    await tabTo(page, tutorPage.card(Q1_CARD));
    await tabTo(page, tutorPage.card(Q1_OTHER_CARD));
    await page.keyboard.press('Space');
    await expect(tutorPage.importButton).toHaveText('Importar 2 cartões');
    await tabTo(page, tutorPage.summary(2));
    await page.keyboard.press('Enter');
    await expect(tutorPage.item(2)).toHaveAttribute('open', '');
    await tabTo(page, tutorPage.card(Q2_CARD));
    await tabTo(page, tutorPage.importButton);

    await tabTo(page, tutorPage.discardButton);
    await page.keyboard.press('Enter');
    await expect(tutorPage.discardDialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tutorPage.discardDialog).toBeHidden();
    await expect(tutorPage.discardButton).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(tutorPage.importButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tutorPage.created('2 cartões criados')).toBeFocused();
    await tabTo(page, tutorPage.reviewLink);
    expect(await readCardsOf(adminClient(), account.user.id)).toHaveLength(2);
  });

  // One test per theme: each one runs several axe scans, too many for a single test timeout.
  for (const theme of ['light', 'dark'] as const) {
    test(`CA-23, CA-24 — ${theme} theme: no serious axe violation, no sideways scroll and 44 px targets`, async ({
      page,
      account,
      tutor,
      isMobile,
    }) => {
      await answerQ3(account.user.id, tutor);
      const tutorPage = new ErrorTutorPage(page);
      const expectAccessible = async () => {
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectNoSeriousA11yViolations(page);
        if (!isMobile) return;
        expect(await scrollWidth(page), page.url()).toBeLessThanOrEqual(360);
        expect(await smallTouchTargets(page), page.url()).toEqual([]);
      };
      const generateAll = async () => {
        await tutorPage.open();
        for (const id of [tutor.q1, tutor.q2, tutor.q3]) await tutorPage.questionLabel(id).click();
        await tutorPage.generateButton.click();
        await expect(tutorPage.requestHeading).toBeVisible();
      };
      try {
        await setThemeInDatabase(theme, account.user);

        await page.goto(practicePath(tutor.answerIds.q1));
        await expect(page.getByRole('link', { name: 'Explicar com o tutor' })).toBeVisible();
        await expectAccessible();

        // First request: open, invalid response, the dialog and the discarded page.
        await generateAll();
        await expectAccessible();
        await check(tutorPage, 'isto não é JSON');
        await expect(tutorPage.alert).toBeVisible();
        await expectAccessible();
        await tutorPage.discardButton.click();
        await expect(tutorPage.discardDialog).toBeVisible();
        await expectAccessible();
        await tutorPage.discardDialog.getByRole('button', { name: 'Descartar tutoria' }).click();
        await expect(tutorPage.discarded).toBeVisible();
        await expectAccessible();

        // Second request stays open while the third is imported: the selection shows both lists.
        await generateAll();
        const openUrl = page.url();
        await page.goto(`${openUrl}?confirm=discard`);
        await expect(page.getByRole('link', { name: 'Cancelar' })).toBeVisible();
        await expectAccessible();

        await generateAll();
        await check(tutorPage, response(tutor, [1, 2, 3]));
        await expect(tutorPage.importButton).toBeVisible();
        await tutorPage.openAllItems();
        await expectAccessible();
        await tutorPage.importButton.click();
        await expect(tutorPage.created('3 cartões criados')).toBeVisible();
        await expectAccessible();
        await page.reload();
        await tutorPage.openAllItems();
        await expectAccessible();

        await tutorPage.open();
        await expect(page.getByText('Nada para explicar nos últimos 30 dias')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Pacotes em aberto' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Tutorias importadas' })).toBeVisible();
        await expectAccessible();

        await clearTutorData(account.user.id);
        await insertAnswers(adminClient(), account.user.id, [
          { questionId: tutor.q1, answer: 'B', correct: false, confidence: 'certain' },
        ]);
        await tutorPage.open();
        await expect(tutorPage.question(tutor.q1)).toBeVisible();
        await expectAccessible();
      } finally {
        await setThemeInDatabase('system', account.user);
      }
    });
  }

  test.describe('without JavaScript', () => {
    let page: Page;
    let tutorPage: ErrorTutorPage;

    test.beforeEach(async ({ browser, account, contextOptions, viewport, isMobile, hasTouch }) => {
      const context = await browser.newContext({
        ...contextOptions,
        viewport,
        isMobile,
        hasTouch,
        storageState: account.session,
        javaScriptEnabled: false,
        baseURL: BASE_URL,
      });
      page = await context.newPage();
      tutorPage = new ErrorTutorPage(page);
    });

    test.afterEach(async () => {
      await page.context().close();
    });

    test('CA-23, CA-24 — from the correction to "N cartões criados"', async ({
      account,
      tutor,
    }) => {
      await page.goto(practicePath(tutor.answerIds.q1));
      await page.getByRole('link', { name: 'Explicar com o tutor' }).click();
      await expect(tutorPage.question(tutor.q1)).toBeChecked();
      await tutorPage.questionLabel(tutor.q2).click();
      await tutorPage.generateButton.click();

      await expect(tutorPage.requestHeading).toBeVisible();
      await expect(tutorPage.pack).toContainText(tutor.q2);
      await expect(tutorPage.copyButton).toHaveCount(0);

      await check(tutorPage, 'isto não é JSON');
      await expect(tutorPage.alert).toContainText('A resposta do Claude tem problemas.');
      await expect(tutorPage.response).toHaveValue('isto não é JSON');

      await check(tutorPage, response(tutor));
      await expect(tutorPage.item(1)).toHaveAttribute('open', '');
      await tutorPage.cardLabel(Q1_OTHER_CARD).click();
      // Without JavaScript the label of the button stays at the total.
      await tutorPage.importButton.click();

      await expect(tutorPage.created('2 cartões criados')).toBeVisible();
      await expect(tutorPage.reviewLink).toBeVisible();
      await expect(tutorPage.backLink).toBeVisible();
      await expect(tutorPage.alert).toHaveCount(0);
      expect(await readCardsOf(adminClient(), account.user.id)).toHaveLength(2);

      await tutorPage.reviewLink.click();
      const review = new ReviewPage(page);
      await expect(review.counts).toHaveText('Aprendendo 0 · Para revisar 0 · Novos 4');
      await expect(page.getByText(Q1_CARD)).toBeVisible();
    });

    test('CA-23 — the selection errors and the discard confirmation on the page', async ({
      account,
      tutor,
    }) => {
      await tutorPage.open();
      await tutorPage.generateButton.click();
      await expect(tutorPage.alert).toContainText('Escolha pelo menos 1 questão.');
      expect(await requestsOf(account.user.id)).toEqual([]);

      await tutorPage.questionLabel(tutor.q1).click();
      await tutorPage.generateButton.click();
      await expect(tutorPage.requestHeading).toBeVisible();
      const requestPath = new URL(page.url()).pathname;

      await tutorPage.discardLink.click();
      await expect(page).toHaveURL(`${requestPath}?confirm=discard`);
      await page.getByRole('link', { name: 'Cancelar' }).click();
      await expect(page).toHaveURL(requestPath);

      await tutorPage.discardLink.click();
      await page.getByRole('button', { name: 'Descartar tutoria' }).click();
      await expect(tutorPage.discarded).toBeVisible();
      expect((await requestsOf(account.user.id))[0]!.status).toBe('discarded');
    });
  });
});
