import { expect, test as base, type BrowserContext } from '@playwright/test';
import { HomePage } from '../pages/HomePage.ts';
import { LoginPage } from '../pages/LoginPage.ts';
import { BASE_URL } from './session.ts';
import {
  adminClient,
  createDisposableUser,
  deleteDisposableUser,
  type DisposableUser,
} from './users.ts';

export const NO_SESSION = { cookies: [], origins: [] };

type Session = Awaited<ReturnType<BrowserContext['storageState']>>;
export type Account = { user: DisposableUser; session: Session };

/** Removes what practice and review write for a user; review logs go with their cards. */
export async function clearStudyData(userId: string): Promise<void> {
  const admin = adminClient();
  const cards = await admin.from('cards').delete().eq('user_id', userId);
  if (cards.error) throw cards.error;
  const answers = await admin.from('answers').delete().eq('user_id', userId);
  if (answers.error) throw answers.error;
}

/**
 * The tests of the importing file run signed in as a disposable user, with one login per worker
 * (local Supabase limits sign-ins). Each test clears the data it depends on.
 */
export const accountTest = base.extend<object, { account: Account }>({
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
      await clearStudyData(user.id);
      await deleteDisposableUser(user);
    },
    { scope: 'worker' },
  ],
  storageState: async ({ account }, provide) => {
    await provide(account.session);
  },
});
