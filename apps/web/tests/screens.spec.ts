import { expect, test } from '@playwright/test';

import {
  decksWithSettings,
  hostedWindowsSnapshot,
  triageNotes,
  useFixtures,
  usePreferences,
} from './fixtures';
import { useProgressFixture } from './progress-fixture';

import type { Page } from '@playwright/test';

/**
 * The screens, in both themes, at both widths.
 *
 * The api is answered from a fixture so the counts, the address and the deck
 * names are the same on every run. A difference in one of these images is a
 * difference in the interface, not in the data.
 */
const THEMES = ['dark', 'light'] as const;
const SNAPSHOT_TIME = new Date('2026-09-25T12:00:00Z');

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  // Nothing is measured for layout, but the tab bar's pill and the segmented
  // thumb are placed from the first frame, so one frame is enough.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test('sign in', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page, { signedIn: false });
      await page.goto('/sign-in');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(`sign-in-${theme}.png`, { fullPage: true });
    });

    test('sign up', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page, { signedIn: false });
      await page.goto('/sign-up');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(`sign-up-${theme}.png`, { fullPage: true });
    });

    test('today', async ({ page }, info) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.clock.setFixedTime(SNAPSHOT_TIME);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: info.outputPath('today.png'),
        fullPage: true,
        animations: 'disabled',
      });

      await expect(page).toHaveScreenshot(`today-${theme}.png`, { fullPage: true });
    });

    test('library', async ({ page }, testInfo) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/library');
      await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Search the Library', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Checks', exact: true })).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: testInfo.outputPath('library.png'),
        fullPage: true,
        animations: 'disabled',
      });

      await expect(page).toHaveScreenshot(`library-${theme}.png`, {
        fullPage: true,
        // Windows Server varies slightly in Cyrillic and tab-glyph rasterization.
        ...(theme === 'dark' && testInfo.project.name === 'phone' && process.env['CI']
          ? { maxDiffPixels: 500 }
          : { maxDiffPixelRatio: 0.001 }),
      });
    });

    test('study progress', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en', glass: 'off' });
      await useFixtures(page);
      await useProgressFixture(page);
      await page.goto('/progress');
      await expect(page.getByRole('heading', { name: 'Workload ahead' })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`study-progress-${theme}.png`, { fullPage: true });
    });

    test('learning plan settings', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en', glass: 'off' });
      await useFixtures(page, {
        decks: decksWithSettings({ d3: { targetLanguage: 'de' }, d7: { targetLanguage: 'en' } }),
      });
      await page.goto('/settings/learning-plan');
      await page.getByText('Split by language', { exact: true }).click();
      await page.getByLabel('German (%)', { exact: true }).fill('60');
      await page.getByLabel('German (%)', { exact: true }).blur();
      await expect(page.getByText('Shared time · 40%')).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`learning-plan-${theme}.png`, { fullPage: true });
    });

    test('expanded library hierarchy', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/library');
      await expect(
        page.getByRole('button', { name: 'Search the Library', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Checks', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Show what is inside', exact: true }).first().click();
      await page.getByRole('button', { name: 'Show what is inside', exact: true }).first().click();
      await expect(page.getByRole('button', { name: /^Verben mit Dativ/ })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`library-hierarchy-${theme}.png`, { fullPage: true });
    });

    test('library checks', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/library');
      await page.getByRole('button', { name: 'Checks', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Checks', exact: true })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`library-checks-${theme}.png`, { fullPage: true });
    });

    for (const languages of [true, false])
      test(languages ? 'deck' : 'deck without languages', async ({ page }) => {
        await usePreferences(page, { theme, locale: 'en' });
        await useFixtures(
          page,
          languages
            ? { decks: decksWithSettings({ d3: { targetLanguage: 'de', nativeLanguage: 'ru' } }) }
            : {},
        );
        await page.route('**/api/decks/d3/practice', (route) =>
          route.fulfill({ json: { run: null, version: 0 } }),
        );
        await page.goto('/notes?deckId=d3');
        await expect(
          page.getByRole('heading', { name: 'Verben mit Dativ', exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: 'Start practice', exact: true }),
        ).toBeEnabled();
        await expect(page.getByRole('button', { name: /^Sorgfalt/ })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Set languages', exact: true })).toHaveCount(
          languages ? 0 : 1,
        );
        await settle(page);
        await expect(page).toHaveScreenshot(
          languages ? `deck-${theme}.png` : `deck-languages-missing-${theme}.png`,
          { fullPage: true },
        );
      });

    test('new deck dialog', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page, {
        decks: decksWithSettings({ d1: { targetLanguage: 'de', nativeLanguage: 'ru' } }),
      });
      await page.goto('/library?folderId=d1');
      await page.getByRole('button', { name: 'New deck', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'New deck' });
      await expect(dialog.getByLabel('Translation language', { exact: true })).toHaveValue('ru');
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await expect(page).toHaveScreenshot(`new-deck-${theme}.png`);
    });

    test('study composition and visible setup', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.clock.setFixedTime(SNAPSHOT_TIME);
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Study setup', exact: true })).toBeVisible();
      await settle(page);
      await page.getByRole('button', { name: 'Study', exact: true }).click();
      await expect(page.getByText('Sorgfalt', { exact: true })).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`study-front-${theme}.png`, {
        fullPage: true,
        maxDiffPixelRatio: 0.001,
      });
      await page.getByRole('button', { name: 'Show answer', exact: true }).click();
      await expect(page.getByText('care, thoroughness', { exact: true })).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`study-answer-${theme}.png`, {
        fullPage: true,
        maxDiffPixelRatio: 0.001,
      });
    });

    test('triage', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page, { notes: triageNotes(3000) });
      await page.goto('/notes?deckId=d5&learning=triage');
      await expect(page.getByText('Wort 1', { exact: true })).toBeVisible();
      await settle(page);
      await expect.soft(page).toHaveScreenshot(`triage-${theme}.png`, { fullPage: true });

      await page.getByRole('button', { name: /^Unsure \d+$/ }).click();
      await page.getByRole('button', { name: /^Known \d+$/ }).click();
      await page.getByRole('button', { name: 'All Notes in triage', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Decisions' })).toBeVisible();
      await settle(page);
      await expect.soft(page).toHaveScreenshot(`triage-list-${theme}.png`);
    });

    test('settings', async ({ page }, info) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/settings');
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: info.outputPath('settings.png'),
        fullPage: true,
        animations: 'disabled',
      });

      await expect(page).toHaveScreenshot(`settings-${theme}.png`, { fullPage: true });
    });

    test('unsaved Note navigation', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/notes/new?deckId=d3');
      await page.getByRole('textbox', { name: 'Word', exact: true }).fill('Behalten');
      await page.getByRole('link', { name: 'Settings', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`unsaved-note-${theme}.png`);
    });

    /*
     * A centred panel, at both widths, from the same component. This is the one
     * that would catch a later change putting the dialog back behind the
     * on-screen keyboard.
     */
    test('a dialog', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Change your password' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      // Clicking a below-the-fold row may scroll it into view before Radix
      // opens the fixed dialog. The backdrop snapshot always starts at the top.
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);

      await expect(page).toHaveScreenshot(`dialog-${theme}.png`);
    });

    /*
     * The step that did not fit. A QR code, the setup key under it and two
     * actions, all of it in one centred panel with nothing scrolled away.
     */
    test('the second factor, at the QR', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Two-factor authentication' }).click();
      await page.getByLabel('Your password').fill('correct horse battery staple');
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByRole('button', { name: 'I have added it' })).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(`totp-scan-${theme}.png`);
    });

    /*
     * What registering ends on. The same centred card as every other signed out
     * screen: it was the last one still pinned to the top of the page.
     */
    test('the codes a new account gets', async ({ page }, testInfo) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page, { signedIn: false });
      await page.goto('/sign-up');
      await page.getByLabel('Email').fill('anna@fastmail.com');
      await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
      await page.getByLabel('Type the password again').fill('correct horse battery');
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByText('4KQPX-2M7JW-DRTKM')).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(
        hostedWindowsSnapshot(`sign-up-codes-${theme}.png`, testInfo.project.name),
      );
    });

    /*
     * The ten codes: the tallest thing this app puts in a dialog, and the one
     * where the action used to sit on top of the field above it.
     */
    test('the ten codes', async ({ page }, testInfo) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Replace your recovery codes' }).click();
      await page.getByLabel('Your password').fill('correct horse battery staple');
      await page.getByRole('button', { name: 'Generate new codes' }).click();
      await expect(page.getByText('4KQPX-2M7JW-DRTKM')).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(
        hostedWindowsSnapshot(`recovery-codes-${theme}.png`, testInfo.project.name),
      );
    });

    /*
     * Leaving, which now costs the password rather than a phrase copied off the
     * screen above the box it goes in.
     */
    test('deleting the account', async ({ page }) => {
      await usePreferences(page, { theme, locale: 'en' });
      await useFixtures(page);
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Delete account' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await settle(page);

      await expect(page).toHaveScreenshot(`delete-account-${theme}.png`);
    });
  });
}

test('stored Russian preference still opens English', async ({ page }) => {
  await usePreferences(page, { theme: 'dark', locale: 'ru' });
  await useFixtures(page);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await settle(page);

  await expect(page.getByText('Language', { exact: true })).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveScreenshot('settings-ru.png', { fullPage: true });
});

test('deleted content recovery is reachable', async ({ page }) => {
  await usePreferences(page, { theme: 'dark', locale: 'en' });
  await useFixtures(page);
  await page.goto('/library/deleted');

  await expect(page.getByRole('heading', { name: 'Deleted' })).toBeVisible();
  await expect(page.getByText('Archived lesson')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible();
});

/**
 * One second factor control, named for the thing and not for the verb.
 *
 * Two rows were drawn whatever the account said, so somebody who had never set
 * one up was offered a row for turning it off. Then it was one row wearing two
 * different labels, which made a setting read as an action. It is one row, with
 * the state underneath it, and the account is what says which state that is.
 */
test.describe('the second factor', () => {
  for (const on of [false, true]) {
    test(`says it is ${on ? 'on' : 'off'}, in one row`, async ({ page }) => {
      await usePreferences(page, { theme: 'dark', locale: 'en' });
      await useFixtures(page, { twoFactor: on });
      await page.goto('/settings');
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

      const control = page.getByRole('button', { name: /Two-factor authentication/ });

      await expect(control).toHaveCount(1);
      await expect(control).toContainText(on ? 'On' : 'Off');

      // The verb belongs inside, on the button that does it, not on the row.
      await expect(page.getByRole('button', { name: /Set up two-factor/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Turn off 2FA$/ })).toHaveCount(0);
    });
  }
});

/**
 * The setting that says the effect reaches cards as well.
 *
 * Settings is the screen where the bug was visible: the two sections built from
 * row groups took the glass and the two built from cards did not, because a
 * card wrote its own surface in a utility and a utility beats the stylesheet.
 * Nothing photographed this scope, which is how a setting that moved a quarter
 * of the interface shipped looking like it worked.
 */
test('glass on the cards as well', async ({ page }) => {
  await usePreferences(page, { theme: 'dark', locale: 'en', glassScope: 'all' });
  await useFixtures(page);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await settle(page);

  const blurred = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-g="card"]')].filter(
        (card) => getComputedStyle(card).backdropFilter !== 'none',
      ).length,
  );

  // Every card on the screen, not the row groups alone.
  const cards = await page.locator('[data-g="card"]').count();
  expect(cards).toBeGreaterThan(0);
  expect(blurred).toBe(cards);

  await expect(page).toHaveScreenshot('settings-glass-cards.png', { fullPage: true });
});

test('glass turned off', async ({ page }, info) => {
  await usePreferences(page, { theme: 'dark', locale: 'en', glass: 'off' });
  await useFixtures(page);
  await page.clock.setFixedTime(SNAPSHOT_TIME);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await settle(page);

  await page.screenshot({
    path: info.outputPath('today-glass-off.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await expect(page).toHaveScreenshot('today-glass-off.png', { fullPage: true });
});
