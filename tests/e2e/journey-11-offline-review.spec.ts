import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { readCardsOf, readLogsOf } from '#factories/cards';
import { createDeck, type Deck } from './data/review.ts';
import { HomePage } from './pages/HomePage.ts';
import { LoginPage } from './pages/LoginPage.ts';
import { OFFLINE_URL, OfflineReviewPage } from './pages/OfflineReviewPage.ts';
import { RATING_NAMES, ReviewPage } from './pages/ReviewPage.ts';
import { accountTest, clearStudyData, NO_SESSION } from './support/account.ts';
import { expectNoSeriousA11yViolations } from './support/axe.ts';
import { hasFocusIndicator, tabTo } from './support/focus.ts';
import { scrollWidth, smallTouchTargets } from './support/layout.ts';
import {
  cacheEntries,
  cachedShellHtml,
  collectPageErrors,
  databaseNames,
  readPending,
  readSnapshot,
  waitForOfflineReady,
} from './support/offline.ts';
import { BASE_URL } from './support/session.ts';
import {
  adminClient,
  createDisposableUser,
  deleteDisposableUser,
  type DisposableUser,
} from './support/users.ts';

const FIRST = 'Enunciado fictício do primeiro cartão.';
const SECOND = 'Enunciado fictício do segundo cartão.';
const THIRD = 'Enunciado fictício do terceiro cartão.';
const COMMENTARY = 'Comentário fictício da revisão offline.';
const NOTHING_DOWNLOADED =
  'Nada foi baixado para revisar sem conexão. Abra a Revisão com internet.';
const ALL_REVIEWED = 'Você revisou tudo o que foi baixado.';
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

/** Three overdue review cards, in queue order. */
async function addThreeCards(deck: Deck) {
  const first = await deck.addQuestionCard({
    statement: FIRST,
    commentary: COMMENTARY,
    dueDaysAgo: 3,
  });
  const second = await deck.addQuestionCard({ statement: SECOND, dueDaysAgo: 2 });
  const third = await deck.addQuestionCard({ statement: THIRD, dueDaysAgo: 1 });
  return { first, second, third };
}

/** Opens /review online and waits until the device can go offline. */
async function prepare(page: Page, userId: string, cards: number) {
  const review = new OfflineReviewPage(page);
  await review.open();
  await expect(review.heading).toBeVisible();
  await waitForOfflineReady(page, { userId, cards });
  return review;
}

async function intervalsOf(review: ReviewPage) {
  const labels: string[] = [];
  for (const name of RATING_NAMES) {
    const button = review.ratingButton(name);
    await expect(button).toHaveText(new RegExp(`^${name} · ${INTERVAL}$`));
    labels.push((await button.textContent()) ?? '');
  }
  return labels;
}

/** Reveals and rates the card on screen; the next front is up when the count shows. */
async function rateOffline(review: OfflineReviewPage, pendingAfter: number) {
  await review.revealOffline();
  await expect(review.answerTitle).toBeFocused();
  await review.rate('Bom');
  await expect(review.pendingCount).toHaveText(
    pendingAfter === 1 ? '1 revisão aguardando envio' : `${pendingAfter} revisões aguardando envio`,
  );
}

/** Width, height and bit depth are the start of the IHDR chunk of a PNG. */
function pngSize(body: Buffer) {
  expect(body.subarray(1, 4).toString('ascii')).toBe('PNG');
  return `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`;
}

base.describe('Journey 11 — installation and access', () => {
  base.use({ storageState: NO_SESSION });

  base('CA-1 — manifest and icons are served without a session', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest', { maxRedirects: 0 });

    expect(response.status()).toBe(200);
    const manifest = (await response.json()) as {
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest).toMatchObject({
      name: 'Gabarita',
      short_name: 'Gabarita',
      start_url: '/review',
      scope: '/',
      display: 'standalone',
      lang: 'pt-BR',
      theme_color: '#22309a',
      background_color: '#fcfcfa',
    });
    expect(manifest.icons.map(({ sizes, purpose }) => [sizes, purpose])).toEqual([
      ['192x192', undefined],
      ['512x512', undefined],
      ['512x512', 'maskable'],
    ]);
    for (const icon of manifest.icons) {
      const file = await request.get(icon.src, { maxRedirects: 0 });
      expect(file.status(), icon.src).toBe(200);
      expect(file.headers()['content-type']).toBe('image/png');
      expect(pngSize(await file.body()), icon.src).toBe(icon.sizes);
    }
  });

  base('CA-1 — /sw.js is served without a session, with its headers', async ({ request }) => {
    const response = await request.get('/sw.js', { maxRedirects: 0 });

    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers['content-type']).toBe('application/javascript; charset=utf-8');
    expect(headers['cache-control']).toBe('no-cache');
    expect(headers['content-security-policy']).toBe("default-src 'self'; script-src 'self'");
    expect(headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'x-robots-tag': 'noindex, nofollow',
    });
  });

  base('CA-2 — the review routes answer 401, never a redirect', async ({ request }) => {
    const responses = [
      await request.get('/api/review/snapshot', { maxRedirects: 0 }),
      await request.post('/api/review/sync', { data: { events: [] }, maxRedirects: 0 }),
    ];

    for (const response of responses) {
      expect(response.status(), response.url()).toBe(401);
      expect(await response.json()).toEqual({ error: 'unauthenticated' });
      expect(response.headers()['cache-control']).toBe('no-store');
    }
  });
});

test.describe('Journey 11 — offline review', () => {
  test('CA-13 — /review registers the worker and keeps the shell and the snapshot', async ({
    page,
    account,
    deck,
  }) => {
    await addThreeCards(deck);
    await prepare(page, account.user.id, 3);

    const registration = await page.evaluate(async () => {
      const ready = await navigator.serviceWorker.ready;
      return { scope: ready.scope, script: ready.active?.scriptURL };
    });
    expect(registration).toEqual({ scope: `${BASE_URL}/`, script: `${BASE_URL}/sw.js` });

    const entries = await cacheEntries(page);
    const names = Object.keys(entries);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^gabarita-offline-\d+$/);
    expect(entries[names[0]!]).toContain(OFFLINE_URL);
    expect(entries[names[0]!]!.some((url) => url.startsWith('/_next/static/'))).toBe(true);
    expect((await readSnapshot(page))?.userId).toBe(account.user.id);
  });

  test('CA-14 — without a network, /review goes to the offline shell and shows the same card', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const { first } = await addThreeCards(deck);
    const errors = collectPageErrors(page);
    const review = await prepare(page, account.user.id, 3);
    await expect(page.getByText(FIRST)).toBeVisible();

    await context.setOffline(true);
    await page.reload();

    await expect(page).toHaveURL(OFFLINE_URL);
    await expect(review.downloadedNotice).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();
    await expect(page.getByText(SECOND)).toHaveCount(0);

    await page.goto(`/review?card=${first.cardId}&reveal=1`);

    await expect(page).toHaveURL(OFFLINE_URL);
    await expect(review.downloadedNotice).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();
    // Hydrated: the client-only button answers.
    await review.revealOffline();
    await expect(review.answerTitle).toBeFocused();
    await expect(review.back.getByText(COMMENTARY)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('CA-14 — without a network, another page leads to the shell, which says only review works', async ({
    page,
    context,
    account,
    deck,
  }) => {
    await addThreeCards(deck);
    const errors = collectPageErrors(page);
    const review = await prepare(page, account.user.id, 3);

    await context.setOffline(true);
    await page.goto('/topics');

    await expect(page).toHaveURL(`${OFFLINE_URL}?from=other`);
    await expect(review.reviewOnlyNotice).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();
    await review.revealOffline();
    await expect(review.answerTitle).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('CA-14 — losing the network with the app open, its links lead to the offline shell', async ({
    page,
    context,
    account,
    deck,
  }) => {
    await addThreeCards(deck);
    const review = await prepare(page, account.user.id, 3);
    const home = new HomePage(page);
    await context.setOffline(true);

    await review.reveal();

    await expect(page).toHaveURL(OFFLINE_URL);
    await expect(review.downloadedNotice).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();

    await home.openMenuIfPresent();
    await home.navigation.getByRole('link', { name: 'Mapa do edital' }).click();

    await expect(page).toHaveURL(`${OFFLINE_URL}?from=other`);
    await expect(review.reviewOnlyNotice).toBeVisible();
    await expect(page.getByText(FIRST)).toBeVisible();
  });

  test('CA-14 — the cached shell hydrates without errors under an unknown query', async ({
    page,
    context,
    account,
    deck,
  }) => {
    await addThreeCards(deck);
    const errors = collectPageErrors(page);
    const review = await prepare(page, account.user.id, 3);
    await context.setOffline(true);

    await review.openShell('?origem=desconhecida&card=x');

    await expect(page).toHaveURL(`${OFFLINE_URL}?origem=desconhecida&card=x`);
    await expect(review.downloadedNotice).toBeVisible();
    await review.revealOffline();
    await expect(review.answerTitle).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('CA-9 and CA-15 — three reviews made offline are sent once on reconnecting', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const seeded = await addThreeCards(deck);
    const cardIds = [seeded.first.cardId, seeded.second.cardId, seeded.third.cardId];
    const review = await prepare(page, account.user.id, 3);
    await review.reveal();
    await expect(review.answerTitle).toBeFocused();
    const onlineIntervals = await intervalsOf(review);
    const before = await readCardsOf(adminClient(), account.user.id);

    await context.setOffline(true);
    await review.openShell();
    await expect(review.downloadedNotice).toBeVisible();
    await expect(review.back).toHaveCount(0);

    await review.revealOffline();

    await expect(review.answerTitle).toBeFocused();
    await expect(review.back.getByText('Gabarito: B')).toBeVisible();
    await expect(review.back.getByText(COMMENTARY)).toBeVisible();
    expect(await intervalsOf(review)).toEqual(onlineIntervals);
    const startedAt = Date.now();
    await review.rate('Bom');
    await expect(review.pendingCount).toHaveText('1 revisão aguardando envio');
    await expect(page.getByText(SECOND)).toBeVisible();
    await rateOffline(review, 2);
    await expect(page.getByText(THIRD)).toBeVisible();
    await rateOffline(review, 3);

    await expect(page.getByText(ALL_REVIEWED)).toBeVisible();
    await expect(review.sendButton).toBeVisible();
    const pending = (await readPending(page))!;
    expect(pending.userId).toBe(account.user.id);
    expect(pending.events.map((event) => [event.cardId, event.rating])).toEqual(
      cardIds.map((id) => [id, 3]),
    );
    for (const event of pending.events) {
      expect(event.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
      expect(event.reviewedAt.getTime()).toBeGreaterThanOrEqual(startedAt);
      expect(event.reviewedAt.getTime()).toBeLessThanOrEqual(Date.now());
      const stored = before.find((card) => card.id === event.cardId)!;
      expect(event.expectedLastReview?.getTime()).toBe(Date.parse(stored.last_review!));
    }
    expect(await readLogsOf(adminClient(), account.user.id)).toEqual([]);
    // The reviews are on the device, not only on screen.
    await page.reload();
    await expect(review.pendingCount).toHaveText('3 revisões aguardando envio');
    await expect(page.getByText(ALL_REVIEWED)).toBeVisible();

    const sent = page.waitForResponse('**/api/review/sync');
    await context.setOffline(false);

    const response = await sent;
    const ids = pending.events.map((event) => event.id);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({
      results: ids.map((id) => ({ id, status: 'applied' })),
    });
    await expect(review.pendingCount).toHaveCount(0);
    await expect(review.sendButton).toHaveCount(0);
    await expect(page.getByText(/ignorada/)).toHaveCount(0);

    const logs = await readLogsOf(adminClient(), account.user.id);
    expect(logs.map((log) => [log.id, log.card_id, log.rating])).toEqual(
      pending.events.map((event) => [event.id, event.cardId, 3]),
    );
    expect(await readPending(page)).toBeNull();

    // What the screen calculated is what the server stored.
    const cards = await readCardsOf(adminClient(), account.user.id);
    const onScreen = (await readSnapshot(page))!.cards;
    for (const id of cardIds) {
      const stored = cards.find((card) => card.id === id)!;
      const shown = onScreen.find((entry) => entry.card.id === id)!.card.fsrs;
      expect(Date.parse(stored.due)).toBe(Date.parse(shown.due));
      expect(Date.parse(stored.last_review!)).toBe(Date.parse(shown.lastReview!));
      expect(stored.stability).toBeCloseTo(shown.stability, 8);
      expect(stored.difficulty).toBeCloseTo(shown.difficulty, 8);
      expect([stored.state, stored.reps, stored.lapses, stored.scheduled_days]).toEqual([
        shown.state,
        shown.reps,
        shown.lapses,
        shown.scheduledDays,
      ]);
    }

    // The same batch again creates nothing.
    const again = await page.evaluate(async (body) => {
      const resent = await fetch('/api/review/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      return resent.json() as Promise<unknown>;
    }, response.request().postData()!);
    expect(again).toEqual({ results: ids.map((id) => ({ id, status: 'already_applied' })) });
    expect(await readLogsOf(adminClient(), account.user.id)).toHaveLength(3);
    expect(await readCardsOf(adminClient(), account.user.id)).toEqual(cards);

    await review.backOnlineLink.click();

    await expect(page).toHaveURL('/review');
    await expect(page.getByText('Revisão de hoje concluída.')).toBeVisible();
    for (const statement of [FIRST, SECOND, THIRD]) {
      await expect(page.getByText(statement)).toHaveCount(0);
    }
    await expect(review.pendingCount).toHaveCount(0);
  });

  test('CA-9 — reopening /review with a network sends what is pending and drops those cards', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const { first, second } = await addThreeCards(deck);
    const review = await prepare(page, account.user.id, 3);
    await context.setOffline(true);
    await review.openShell();
    await rateOffline(review, 1);
    await rateOffline(review, 2);
    // The app is closed before the network comes back.
    await page.close();
    await context.setOffline(false);

    const reopened = await context.newPage();
    const online = new OfflineReviewPage(reopened);
    await online.open();

    await expect(reopened.getByText(THIRD)).toBeVisible();
    await expect(reopened.getByText(FIRST)).toHaveCount(0);
    await expect(online.counts).toHaveText('Aprendendo 0 · Para revisar 1 · Novos 0');
    await expect(online.pendingCount).toHaveCount(0);
    const logs = await readLogsOf(adminClient(), account.user.id);
    expect(logs.map((log) => log.card_id)).toEqual([first.cardId, second.cardId]);
    expect(await readPending(reopened)).toBeNull();
  });

  test('CA-12 and CA-15 — a card rated elsewhere is ignored with a warning after "Enviar agora"', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const { first } = await addThreeCards(deck);
    const review = await prepare(page, account.user.id, 3);
    await context.setOffline(true);
    await review.openShell();
    await rateOffline(review, 1);

    // Still offline: the button says it could not send and the review stays.
    await review.sendButton.click();
    await expect(page.getByText(/^Não foi possível enviar agora\./)).toBeVisible();
    await expect(review.pendingCount).toHaveText('1 revisão aguardando envio');

    const changed = await adminClient()
      .from('cards')
      .update({ last_review: new Date(Date.now() - 60_000).toISOString() })
      .eq('id', first.cardId);
    expect(changed.error).toBeNull();
    await context.setOffline(false);

    await expect(
      page.getByRole('status').filter({
        hasText: '1 revisão ignorada: o cartão foi avaliado em outra aba ou aparelho.',
      }),
    ).toBeVisible();
    await expect(review.pendingCount).toHaveCount(0);
    expect(await readPending(page)).toBeNull();
    expect(await readLogsOf(adminClient(), account.user.id)).toEqual([]);
  });

  test('CA-15 — with nothing downloaded, the shell says to open the review online', async ({
    page,
    context,
    account,
  }) => {
    await clearStudyData(account.user.id);
    const review = await prepare(page, account.user.id, 0);
    await context.setOffline(true);

    await page.reload();

    await expect(page).toHaveURL(OFFLINE_URL);
    await expect(page.getByText(NOTHING_DOWNLOADED)).toBeVisible();
    await expect(review.heading).toBeVisible();
    await expect(review.revealButton).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('CA-17 — the Cache Storage holds only the shell and static files, with no personal data', async ({
    page,
    context,
    account,
    deck,
  }) => {
    const { first } = await addThreeCards(deck);
    await deck.addConceptCard('Frente fictícia do conceito', 'Verso fictício do conceito');
    const review = await prepare(page, account.user.id, 4);
    await page.goto(`/review?card=${first.cardId}&reveal=1`);
    await expect(review.back.getByText(COMMENTARY)).toBeVisible();
    for (const path of ['/topics', '/questions', '/settings']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
    await context.setOffline(true);
    await review.openShell();
    await rateOffline(review, 1);
    await context.setOffline(false);
    await expect(review.pendingCount).toHaveCount(0);
    await expect
      .poll(async () => (await readLogsOf(adminClient(), account.user.id)).length)
      .toBe(1);
    await review.backOnlineLink.click();
    await expect(page).toHaveURL('/review');
    // The rated card leaves the snapshot only when the new one arrives.
    await waitForOfflineReady(page, { userId: account.user.id, cards: 3 });

    await expect.poll(async () => Object.keys(await cacheEntries(page)).length).toBe(1);
    const [entries] = Object.values(await cacheEntries(page));
    expect(
      entries!.filter((url) => url !== OFFLINE_URL && !url.startsWith('/_next/static/')),
    ).toEqual([]);
    expect(entries).toContain(OFFLINE_URL);

    const html = (await cachedShellHtml(page))!;
    for (const personal of [
      FIRST,
      SECOND,
      THIRD,
      COMMENTARY,
      'Frente fictícia do conceito',
      'Verso fictício do conceito',
      account.user.email,
      account.user.id,
    ]) {
      expect(html).not.toContain(personal);
    }
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`CA-18 — ${theme} theme: the offline shell works by keyboard, with no serious axe violation`, async ({
      page,
      context,
      account,
      deck,
      isMobile,
    }) => {
      const check = async () => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Revisão']);
        await expectNoSeriousA11yViolations(page);
        if (!isMobile) return;
        expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
        expect(await smallTouchTargets(page)).toEqual([]);
      };
      // A fenced block, to check that the card does not widen a 360 px screen.
      const code =
        '\n\n```\nenunciado_ficticio --opcao-muito-longa=valor --outra-opcao-muito-longa=outro-valor\n```';
      await deck.addQuestionCard({
        statement: `${FIRST}${code}`,
        commentary: COMMENTARY,
        dueDaysAgo: 2,
      });
      await deck.addQuestionCard({ statement: SECOND, dueDaysAgo: 1 });
      const review = await prepare(page, account.user.id, 2);
      await context.setOffline(true);
      await review.openShell();
      await expect(review.downloadedNotice).toBeVisible();
      await page.evaluate((value) => {
        document.documentElement.setAttribute('data-theme', value);
      }, theme);
      await check();

      await tabTo(page, review.revealButton);
      await page.keyboard.press('Enter');

      await expect(review.answerTitle).toBeFocused();
      expect(await hasFocusIndicator(review.answerTitle)).toBe(true);
      await check();
      await tabTo(page, review.ratingButton('Bom'));
      await page.keyboard.press('Enter');

      await expect(review.questionTitle).toBeFocused();
      await expect(page.getByText(SECOND)).toBeVisible();
      await expect(review.pendingCount).toHaveText('1 revisão aguardando envio');
      await check();

      await tabTo(page, review.revealButton);
      await page.keyboard.press('Enter');
      await expect(review.answerTitle).toBeFocused();
      await tabTo(page, review.ratingButton('Bom'));
      await page.keyboard.press('Enter');

      await expect(page.getByText(ALL_REVIEWED)).toBeVisible();
      await expect(review.queueTitle).toBeFocused();
      await check();
    });
  }
});

/** A user of its own, with `count` review cards: these tests end sessions. */
async function disposableWithCards(count: number, statements = [FIRST, SECOND, THIRD]) {
  const user = await createDisposableUser();
  const deck = await createDeck(user.id);
  for (const [index, statement] of statements.slice(0, count).entries()) {
    await deck.addQuestionCard({ statement, dueDaysAgo: count - index });
  }
  return {
    user,
    async remove() {
      await clearStudyData(user.id);
      await deck.cleanup();
      await deleteDisposableUser(user);
    },
  };
}

function disposableWithCard(statement: string) {
  return disposableWithCards(1, [statement]);
}

async function signIn(page: Page, user: DisposableUser) {
  const login = new LoginPage(page);
  await login.open();
  await login.login(user.email, user.password);
  await expect(new HomePage(page).heading).toBeVisible();
}

base.describe('Journey 11 — leaving the account', () => {
  base.use({ storageState: NO_SESSION });

  base(
    'CA-16 and CA-34 — "Sair" empties the device only after the server ends the session',
    async ({ page }) => {
      const owner = await disposableWithCard(FIRST);
      try {
        await signIn(page, owner.user);
        await prepare(page, owner.user.id, 1);
        expect(await databaseNames(page)).toContain('gabarita');
        // The state of the device when the logout request leaves the page and when it is answered.
        let onLogout: { databases: unknown; caches: string[] } | undefined;
        await page.route('**/api/auth/logout', async (route) => {
          onLogout = {
            databases: await databaseNames(page),
            caches: Object.keys(await cacheEntries(page)),
          };
          await route.continue();
        });

        await new HomePage(page).logout();

        await expect(page).toHaveURL('/login');
        expect(onLogout).toBeDefined();
        expect(onLogout!.databases).toContain('gabarita');
        expect(onLogout!.caches.length).toBeGreaterThan(0);
        expect(await databaseNames(page)).toEqual([]);
        expect(await cacheEntries(page)).toEqual({});
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-16 — a snapshot stored while "Sair" is being answered is emptied with the rest',
    async ({ page }) => {
      const owner = await disposableWithCard(FIRST);
      try {
        await signIn(page, owner.user);
        // The answer is produced with the session still open and held until "Sair" is on its way.
        let release: () => void = () => {};
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/api/review/snapshot', async (route) => {
          const response = await route.fetch();
          await released;
          await route.fulfill({ response });
        });
        let storedBeforeLogout = false;
        await page.route('**/api/auth/logout', async (route) => {
          release();
          // The snapshot is stored while the server has not answered the logout yet.
          await expect.poll(() => readSnapshot(page)).not.toBeNull();
          storedBeforeLogout = true;
          await route.continue();
        });
        const requested = page.waitForRequest('**/api/review/snapshot');
        await page.goto('/review');
        await requested;

        await new HomePage(page).logout();

        await expect(page).toHaveURL('/login');
        expect(storedBeforeLogout).toBe(true);
        expect(await databaseNames(page)).toEqual([]);
        expect(await cacheEntries(page)).toEqual({});
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-16 and CA-11 — another account sees nothing of the one before and is told of the discard',
    async ({ page, context }) => {
      const previous = await disposableWithCard(FIRST);
      const nextUser = await createDisposableUser();
      try {
        await signIn(page, previous.user);
        const review = await prepare(page, previous.user.id, 1);
        await context.setOffline(true);
        await review.openShell();
        await rateOffline(review, 1);

        // The session ends without "Sair", as when it expires while offline.
        await context.clearCookies();
        await context.setOffline(false);
        await expect(page.getByText('Entre de novo para enviar as revisões.')).toBeVisible();
        await expect(review.pendingCount).toHaveText('1 revisão aguardando envio');
        expect(await readLogsOf(adminClient(), previous.user.id)).toEqual([]);

        await signIn(page, nextUser);
        await review.open();

        await expect(page.getByText('1 revisão de outra conta foi descartada.')).toBeVisible();
        await expect(page.getByText('Você ainda não tem cartões.')).toBeVisible();
        await expect(page.getByText(FIRST)).toHaveCount(0);
        await expect(review.pendingCount).toHaveCount(0);
        await expect.poll(async () => (await readSnapshot(page))?.userId).toBe(nextUser.id);
        expect((await readSnapshot(page))!.cards).toEqual([]);
        expect(await readPending(page)).toBeNull();
        expect(await readLogsOf(adminClient(), previous.user.id)).toEqual([]);
        expect(await readLogsOf(adminClient(), nextUser.id)).toEqual([]);

        await context.setOffline(true);
        await page.reload();
        await expect(page.getByText(NOTHING_DOWNLOADED)).toBeVisible();
        await expect(page.getByText(FIRST)).toHaveCount(0);
      } finally {
        await previous.remove();
        await deleteDisposableUser(nextUser);
      }
    },
  );
});

const UNSENT_TWO =
  '2 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. ' +
  'Não foi possível enviá-las agora; cancele para tentar de novo.';
const SYNC_ROUTE = '**/api/review/sync';

function countSyncPosts(page: Page) {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().endsWith('/api/review/sync')) return;
    posts.push(request.postData() ?? '');
  });
  return posts;
}

/**
 * Records whether the sending label or a dialog ever showed, even for an instant. The record is
 * kept outside the page, so it survives the navigation to /login.
 */
async function watchLeaveInterface(page: Page) {
  const seen: string[] = [];
  await page.exposeFunction('reportLeaveInterface', (what: string) => {
    seen.push(what);
  });
  await page.addInitScript(() => {
    const report = Reflect.get(window, 'reportLeaveInterface') as (what: string) => void;
    new MutationObserver(() => {
      if (document.querySelector('dialog[open]')) report('dialog');
      for (const button of document.querySelectorAll('button')) {
        if (button.textContent?.includes('Enviando revisões')) report('sending label');
      }
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  return seen;
}

/** The device is empty and the server no longer knows the session. */
async function expectSignedOutAndEmpty(page: Page) {
  await expect(page).toHaveURL('/login');
  await expect(new LoginPage(page).heading).toBeVisible();
  expect(await databaseNames(page)).toEqual([]);
  expect(await cacheEntries(page)).toEqual({});
  const home = await page.request.get('/', { maxRedirects: 0 });
  expect(home.status()).toBe(307);
}

/**
 * Signs in, reviews `count` cards without a network and comes back online on the home page with
 * the reviews still on the device: the send made on reconnecting is answered with 503.
 */
async function leaveReviewsUnsent(
  page: Page,
  context: BrowserContext,
  userId: string,
  cards: number,
  count: number,
) {
  const review = await prepare(page, userId, cards);
  await context.setOffline(true);
  await review.openShell();
  for (let rated = 1; rated <= count; rated += 1) await rateOffline(review, rated);
  await page.route(SYNC_ROUTE, (route) => route.fulfill({ status: 503, json: {} }));
  const refused = page.waitForResponse(SYNC_ROUTE);
  await context.setOffline(false);
  expect((await refused).status()).toBe(503);
  // The home page sends nothing by itself, so only "Sair" can send from here.
  const home = new HomePage(page);
  await home.open();
  await expect(home.heading).toBeVisible();
  expect((await readPending(page))!.events).toHaveLength(count);
  return home;
}

base.describe('Journey 11 — leaving with and without unsent reviews (amendment 1)', () => {
  base.use({ storageState: NO_SESSION });

  base(
    'CA-20 — with no database on the device, "Sair" sends and asks nothing',
    async ({ page }) => {
      const owner = await disposableWithCard(FIRST);
      try {
        const seen = await watchLeaveInterface(page);
        const posts = countSyncPosts(page);
        await signIn(page, owner.user);
        expect(await databaseNames(page)).toEqual([]);

        await new HomePage(page).logout();

        await expectSignedOutAndEmpty(page);
        expect(posts).toEqual([]);
        expect(seen).toEqual([]);
      } finally {
        await owner.remove();
      }
    },
  );

  base('CA-20 — with an empty queue, "Sair" sends and asks nothing', async ({ page }) => {
    const owner = await disposableWithCard(FIRST);
    try {
      const seen = await watchLeaveInterface(page);
      const posts = countSyncPosts(page);
      await signIn(page, owner.user);
      await prepare(page, owner.user.id, 1);
      expect(await readPending(page)).toBeNull();

      await new HomePage(page).logout();

      await expectSignedOutAndEmpty(page);
      expect(posts).toEqual([]);
      expect(seen).toEqual([]);
    } finally {
      await owner.remove();
    }
  });

  base(
    'CA-21 — with a network, "Sair" sends the three reviews in one POST and asks nothing',
    async ({ page, context }) => {
      const owner = await disposableWithCards(3);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 3, 3);
        const pending = (await readPending(page))!.events;
        await page.unroute(SYNC_ROUTE);
        // Held, so the state of the button while sending can be looked at.
        let release: () => void = () => {};
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(SYNC_ROUTE, async (route) => {
          await released;
          await route.continue();
        });
        const posts = countSyncPosts(page);
        let dialogs = 0;
        await page.exposeFunction('reportDialog', () => {
          dialogs += 1;
        });
        await page.evaluate(() => {
          const report = Reflect.get(window, 'reportDialog') as () => void;
          new MutationObserver(() => {
            if (document.querySelector('dialog[open]')) report();
          }).observe(document, { subtree: true, childList: true, attributes: true });
        });

        await home.pressLogout();

        await expect(home.sendingButton).toBeDisabled();
        await expect(home.sendingButton).toHaveAttribute('aria-busy', 'true');
        expect(await readLogsOf(adminClient(), owner.user.id)).toEqual([]);
        release();

        await expectSignedOutAndEmpty(page);
        expect(posts).toHaveLength(1);
        const sent = JSON.parse(posts[0]!) as { events: Array<{ id: string }> };
        const ids = pending.map((event) => event.id);
        expect(sent.events.map((event) => event.id)).toEqual(ids);
        const logs = await readLogsOf(adminClient(), owner.user.id);
        expect(logs.map((log) => log.id)).toEqual(ids);
        expect(dialogs).toBe(0);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-22 and CA-26 — on a 503 "Sair" asks; "Cancelar" keeps everything, "Sair e apagar" empties',
    async ({ page, context }) => {
      const owner = await disposableWithCards(3);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 3, 2);
        const pending = await readPending(page);
        const cached = await cacheEntries(page);
        const posts = countSyncPosts(page);

        await home.pressLogout();

        await expect(home.leaveDialog).toBeVisible();
        await expect(home.leaveDialog).toHaveAttribute('aria-modal', 'true');
        await expect(home.leaveDialog).toHaveAccessibleDescription(UNSENT_TWO);
        await expect(home.cancelLeaveButton).toBeFocused();
        await expect(home.confirmLeaveButton).toBeVisible();
        expect(await readPending(page)).toEqual(pending);
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
        expect(posts).toHaveLength(1);

        await home.cancelLeaveButton.click();

        await expect(home.leaveDialog).toHaveCount(0);
        await expect(home.logoutButton).toBeFocused();
        await expect(home.logoutButton).toBeEnabled();
        expect(await readPending(page)).toEqual(pending);
        expect(await cacheEntries(page)).toEqual(cached);
        const review = new OfflineReviewPage(page);
        await review.open();
        await expect(review.heading).toBeVisible();
        await expect(review.pendingCount).toHaveText('2 revisões aguardando envio');

        // /review sends on arrival: that send settles before the next one is counted.
        await expect(review.sendButton).toBeEnabled();
        await home.open();
        await expect(home.heading).toBeVisible();
        const before = posts.length;
        await home.pressLogout();
        await expect(home.leaveDialog).toBeVisible();
        expect(posts.length).toBe(before + 1);

        await home.confirmLeaveButton.click();

        await expectSignedOutAndEmpty(page);
        expect(await readLogsOf(adminClient(), owner.user.id)).toEqual([]);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-26 — Esc closes the confirmation and gives the focus back to "Sair"',
    async ({ page, context }) => {
      const owner = await disposableWithCards(2);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 2, 2);
        const pending = await readPending(page);
        await home.pressLogout();
        await expect(home.cancelLeaveButton).toBeFocused();

        await page.keyboard.press('Escape');

        await expect(home.leaveDialog).toHaveCount(0);
        await expect(home.logoutButton).toBeVisible();
        await expect(home.logoutButton).toBeFocused();
        expect(await readPending(page)).toEqual(pending);
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-22 and CA-26 — with the mobile menu closed during the send, the confirmation still shows and "Cancelar" focuses a visible "Sair"',
    async ({ page, context, isMobile }) => {
      base.skip(!isMobile, 'only the mobile menu hides "Sair"');
      const owner = await disposableWithCards(2);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 2, 2);
        await page.unroute(SYNC_ROUTE);
        let release: () => void = () => {};
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(SYNC_ROUTE, async (route) => {
          await released;
          await route.fulfill({ status: 503, json: {} });
        });

        await home.pressLogout();
        await expect(home.sendingButton).toBeDisabled();
        await home.menuButton.click();
        await expect(home.menuButton).toHaveAttribute('aria-expanded', 'false');
        await expect(home.sendingButton).toBeHidden();
        release();

        await expect(home.leaveDialog).toBeVisible();
        await expect(home.leaveDialog).toHaveAccessibleDescription(UNSENT_TWO);
        await expect(home.cancelLeaveButton).toBeFocused();

        await home.cancelLeaveButton.click();

        await expect(home.leaveDialog).toHaveCount(0);
        await expect(home.menuButton).toHaveAttribute('aria-expanded', 'true');
        await expect(home.logoutButton).toBeVisible();
        await expect(home.logoutButton).toBeFocused();
        expect((await readPending(page))!.events).toHaveLength(2);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-30 — the confirmation passes axe in both themes, fits the screen and keeps Tab inside',
    async ({ page, context, isMobile }) => {
      const owner = await disposableWithCards(2);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 2, 2);
        await home.pressLogout();
        await expect(home.cancelLeaveButton).toBeFocused();
        await expect(home.leaveDialog).toContainText('serão apagadas se você sair');

        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate((value) => {
            document.documentElement.setAttribute('data-theme', value);
          }, theme);
          await expectNoSeriousA11yViolations(page);
          if (!isMobile) continue;
          expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
          const box = (await home.leaveDialog.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(360);
          expect(box.y + box.height).toBeLessThanOrEqual(800);
          expect(await smallTouchTargets(page)).toEqual([]);
        }

        const focused: string[] = [];
        for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
          await page.keyboard.press(key);
          focused.push(
            await page.evaluate(() => {
              const active = document.activeElement;
              // Body is where the focus rests while it is on the browser's own bar.
              if (!active || active === document.body) return 'browser';
              return active.closest('dialog') ? active.textContent! : `outside: ${active.tagName}`;
            }),
          );
        }
        expect(focused.filter((entry) => entry.startsWith('outside'))).toEqual([]);
        expect(focused).toContain('Cancelar');
        expect(focused).toContain('Sair e apagar');
      } finally {
        await owner.remove();
      }
    },
  );
});

base.describe('Journey 11 — leaving without JavaScript', () => {
  base.use({ storageState: NO_SESSION, javaScriptEnabled: false });

  base(
    'CA-28 — without JavaScript, "Sair" posts the form and ends the session',
    async ({ page, isMobile }) => {
      // The mobile menu only opens with JavaScript, so "Sair" cannot be reached there (the shell
      // was already so before SPEC-021).
      base.skip(isMobile, 'the mobile menu needs JavaScript');
      const user = await createDisposableUser();
      try {
        await signIn(page, user);

        await new HomePage(page).logoutButton.click();

        await expect(page).toHaveURL('/login');
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(307);
      } finally {
        await deleteDisposableUser(user);
      }
    },
  );
});

const OFFLINE_NOTICE =
  'Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho.';

/** What the device holds, to compare before and after a refused "Sair". */
async function deviceState(page: Page) {
  return {
    databases: await databaseNames(page),
    caches: await cacheEntries(page),
    pending: await readPending(page),
    snapshot: await readSnapshot(page),
  };
}

base.describe('Journey 11 — "Sair" without the server (amendment 2)', () => {
  base.use({ storageState: NO_SESSION });

  base(
    'CA-31 — offline, "Sair" warns, keeps everything and the reviews are sent on reconnecting',
    async ({ page, context }) => {
      const owner = await disposableWithCards(3);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 3, 2);
        await page.unroute(SYNC_ROUTE);
        const before = await deviceState(page);
        const posts: string[] = [];
        page.on('request', (request) => {
          if (request.method() === 'POST') posts.push(request.url());
        });
        const errors = collectPageErrors(page);
        await context.setOffline(true);

        await home.pressLogout();

        const notice = home.leaveNotice(OFFLINE_NOTICE);
        await expect(notice).toBeVisible();
        await expect(home.logoutButton).toBeEnabled();
        await expect(home.leaveDialog).toHaveCount(0);
        await expect(page.getByText('Algo deu errado')).toHaveCount(0);
        expect(posts).toEqual([]);
        expect(await deviceState(page)).toEqual(before);
        expect(errors).toEqual([]);

        await context.setOffline(false);
        const review = new OfflineReviewPage(page);
        await review.open();
        await expect(review.heading).toBeVisible();
        // The session was never ended: /review sends what was waiting.
        await expect
          .poll(async () => (await readLogsOf(adminClient(), owner.user.id)).length)
          .toBe(2);
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-31 — the offline notice keeps its distance from "Sair", passes axe in both themes and fits 360 px',
    async ({ page, context, isMobile }) => {
      const owner = await disposableWithCards(1);
      try {
        await signIn(page, owner.user);
        await prepare(page, owner.user.id, 1);
        const home = new HomePage(page);
        await home.open();
        await expect(home.heading).toBeVisible();
        await context.setOffline(true);

        await home.pressLogout();

        const notice = home.leaveNotice(OFFLINE_NOTICE);
        await expect(notice).toBeVisible();
        // Room between "Sair" and the notice: --space-3 in design/tokens.json.
        const button = (await home.logoutButton.boundingBox())!;
        const alert = (await notice.boundingBox())!;
        // --space-3 in design/tokens.json, the margin a notice owns
        expect(alert.y - (button.y + button.height)).toBeGreaterThanOrEqual(12);
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate((value) => {
            document.documentElement.setAttribute('data-theme', value);
          }, theme);
          await expectNoSeriousA11yViolations(page);
          if (!isMobile) continue;
          expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
          const box = (await notice.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(360);
          expect(await smallTouchTargets(page)).toEqual([]);
        }
        await context.setOffline(false);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-32 — with a network but no answer from the server, "Sair" warns and keeps everything',
    async ({ page }) => {
      const owner = await disposableWithCards(1);
      try {
        await signIn(page, owner.user);
        await prepare(page, owner.user.id, 1);
        const home = new HomePage(page);
        await home.open();
        await expect(home.heading).toBeVisible();
        const before = await deviceState(page);
        await page.route('**/api/auth/logout', (route) => route.abort());

        await home.pressLogout();

        await expect(home.leaveNotice(OFFLINE_NOTICE)).toBeVisible();
        await expect(home.logoutButton).toBeEnabled();
        expect(await deviceState(page)).toEqual(before);
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-33 — when the server refuses to end the session, the notice says it could not confirm',
    async ({ page }) => {
      const owner = await disposableWithCards(1);
      try {
        await signIn(page, owner.user);
        await prepare(page, owner.user.id, 1);
        const home = new HomePage(page);
        await home.open();
        await expect(home.heading).toBeVisible();
        const before = await deviceState(page);
        await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 503, json: {} }));

        await home.pressLogout();

        await expect(
          home.leaveNotice(
            'Não foi possível confirmar a saída. Tente de novo; nada foi apagado deste aparelho.',
          ),
        ).toBeVisible();
        expect(await deviceState(page)).toEqual(before);
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-35 — in the confirmation, a failing logout closes the dialog, keeps everything and warns',
    async ({ page, context }) => {
      const owner = await disposableWithCards(3);
      try {
        await signIn(page, owner.user);
        const home = await leaveReviewsUnsent(page, context, owner.user.id, 3, 2);
        await page.route('**/api/auth/logout', (route) => route.abort());
        await home.pressLogout();
        await expect(home.leaveDialog).toBeVisible();
        const before = await deviceState(page);

        await home.confirmLeaveButton.click();

        await expect(home.leaveDialog).toHaveCount(0);
        await expect(home.leaveNotice(OFFLINE_NOTICE)).toBeVisible();
        await expect(home.logoutButton).toBeEnabled();
        expect(await deviceState(page)).toEqual(before);
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(200);
        await page.unroute('**/api/auth/logout');
        const review = new OfflineReviewPage(page);
        await review.open();
        await expect(review.pendingCount).toHaveText('2 revisões aguardando envio');
      } finally {
        await owner.remove();
      }
    },
  );

  base(
    'CA-34 — with a network, "Sair" ends the session through fetch and empties the device',
    async ({ page }) => {
      const owner = await disposableWithCards(1);
      try {
        await signIn(page, owner.user);
        await prepare(page, owner.user.id, 1);
        const home = new HomePage(page);
        await home.open();
        await expect(home.heading).toBeVisible();
        const logout = page.waitForResponse('**/api/auth/logout');

        await home.pressLogout();

        expect((await logout).status()).toBe(204);
        await expectSignedOutAndEmpty(page);
      } finally {
        await owner.remove();
      }
    },
  );
});

base.describe('Journey 11 — leaving without JavaScript (amendment 2)', () => {
  base.use({ storageState: NO_SESSION, javaScriptEnabled: false });

  base(
    'CA-38 — without JavaScript, "Sair" still ends the session through the form',
    async ({ page, isMobile }) => {
      base.skip(isMobile, 'the mobile menu needs JavaScript');
      const user = await createDisposableUser();
      try {
        await signIn(page, user);
        let apiCalls = 0;
        page.on('request', (request) => {
          if (request.url().includes('/api/auth/logout')) apiCalls += 1;
        });

        await new HomePage(page).logoutButton.click();

        await expect(page).toHaveURL('/login');
        expect((await page.request.get('/', { maxRedirects: 0 })).status()).toBe(307);
        expect(apiCalls).toBe(0);
      } finally {
        await deleteDisposableUser(user);
      }
    },
  );
});
