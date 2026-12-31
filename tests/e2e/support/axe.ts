import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const FAILING_IMPACTS = new Set(['serious', 'critical']);

/**
 * Changing the theme animates the backgrounds of buttons and links while their text changes at once:
 * a scan in between measures colors that belong to neither theme.
 */
async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const running = document.getAnimations().filter((item) => item instanceof CSSTransition);
    await Promise.allSettled(running.map((transition) => transition.finished));
  });
}

/** Scans the whole page (color contrast included) and fails on serious or critical violations. */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  // After a server action, Next.js swaps the page metadata and leaves the document untitled for a moment.
  await expect(page).toHaveTitle(/\S/);
  await waitForTransitions(page);
  const result = await new AxeBuilder({ page }).analyze();
  const serious = result.violations
    .filter((violation) => FAILING_IMPACTS.has(violation.impact ?? ''))
    .map((violation) => ({
      rule: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.map((node) => node.target.join(' ')),
    }));
  expect(serious, `Serious or critical violations at ${page.url()}`).toEqual([]);
}
