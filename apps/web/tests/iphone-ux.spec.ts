const locale = 'en';
import { expect, test } from '@playwright/test';

import { useFixtures as stubApi, usePreferences as setPreferences } from './fixtures';

import type { Page } from '@playwright/test';

async function setup(page: Page, locale: 'en' | 'ru' = 'en') {
  await setPreferences(page, { theme: locale === 'ru' ? 'light' : 'dark', locale, glass: 'off' });
  await stubApi(page, { collectionDownload: false });
  let note = {
    id: 'mobile',
    deckId: 'd1',
    noteType: 'vocab',
    fields: { term: 'lernen', translation: 'learn' },
    tags: [] as string[],
    status: 'active',
  };
  const control = {
    delay: 0,
    fail: false,
    patches: [] as Record<string, unknown>[],
    statuses: [] as string[],
    active: 0,
    peak: 0,
    reads: 0,
  };
  await page.route('**/api/notes/mobile', async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON();
      control.patches.push(body);
      control.peak = Math.max(control.peak, ++control.active);
      await new Promise((resolve) => setTimeout(resolve, control.delay));
      control.active--;
      if (control.fail) return route.abort('failed');
      note = { ...note, ...body };
    } else control.reads++;
    return route.fulfill({
      json: {
        note,
        cards: [
          {
            id: 'card',
            direction: 'recognition',
            slot: 0,
            reps: 0,
            state: 'new',
            due: '2026-01-01T00:00:00Z',
          },
        ],
      },
    });
  });
  await page.route('**/api/notes/status', async (route) => {
    const { status } = route.request().postDataJSON();
    control.statuses.push(status);
    await new Promise((resolve) => setTimeout(resolve, control.delay));
    if (control.fail) return route.abort('failed');
    note = { ...note, status };
    return route.fulfill({ json: { changed: 1 } });
  });
  await page.route('**/api/notes?**', (route) => route.fulfill({ json: { items: [note] } }));
  return { control, stored: () => note };
}

test('slow autosave drains newer edits without moving the focused field or refetching it', async ({
  page,
}) => {
  const { control, stored } = await setup(page);
  control.delay = 1200;
  await page.goto('/notes/mobile');
  const field = page.getByRole('textbox', { name: 'Translation', exact: true });
  await field.fill('first edit');
  const initial = await field.boundingBox();
  await expect.poll(() => control.patches.length).toBe(1);
  await field.fill('latest edit');
  await expect(field).toBeFocused();
  await expect.poll(() => stored().fields.translation).toBe('latest edit');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect(control.peak).toBe(1);
  expect(control.reads).toBe(1);
  expect(Math.abs((await field.boundingBox())!.y - initial!.y)).toBeLessThanOrEqual(1);
  await expect(field).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('editor-mobile.png'), fullPage: true });
});

test('failed autosave keeps the draft, reports failure and retries without a global toast', async ({
  page,
}) => {
  const { control, stored } = await setup(page);
  await page.goto('/notes/mobile');
  control.fail = true;
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('retained');
  const retry = page.getByRole('button', { name: /Not saved/ });
  await expect(retry).toBeVisible();
  expect(stored().fields.translation).toBe('learn');
  await expect(page.locator('[data-g="toast"]')).toHaveCount(0);
  control.fail = false;
  await retry.click();
  await expect.poll(() => stored().fields.translation).toBe('retained');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

test('navigation flushes a pending draft before leaving the editor', async ({ page }) => {
  const { control, stored } = await setup(page);
  control.delay = 1500;
  await page.goto('/notes/mobile');
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('before leaving');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/library$/, { timeout: 700 });
  await expect.poll(() => stored().fields.translation, { timeout: 2500 }).toBe('before leaving');
});

test('Known responds immediately, rejects repeated taps and rolls back on failure', async ({
  page,
}) => {
  const { control } = await setup(page);
  control.delay = 1500;
  await page.goto('/notes/mobile');
  const mark = page.getByRole('button', { name: 'Mark as known', exact: true });
  await mark.click();
  await expect(page.getByRole('status').filter({ hasText: /^Known$/ })).toBeVisible({
    timeout: 500,
  });
  const returnToStudy = page.getByRole('button', { name: 'Return to study', exact: true });
  await expect(returnToStudy).toBeDisabled();
  await returnToStudy.evaluate((button: HTMLButtonElement) => {
    for (let i = 0; i < 5; i++) button.click();
  });
  await expect(returnToStudy).toBeEnabled();
  expect(control.statuses).toEqual(['known']);
  control.fail = true;
  await returnToStudy.click();
  await expect(returnToStudy).toBeEnabled();
  await expect(page.getByRole('status').filter({ hasText: /^Known$/ })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(control.statuses).toEqual(['known', 'active']);
});

test('empty decks hide browse controls; selection actions stay in the page and offer both status directions', async ({
  page,
}) => {
  await setup(page);
  await page.route('**/api/notes?**', (route) => route.fulfill({ json: { items: [] } }));
  await page.goto('/notes?deckId=d1');
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeVisible();
  await page.unroute('**/api/notes?**');
  await stubApi(page);
  await page.reload();
  await page.getByRole('button', { name: 'Select notes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exit selection', exact: true })).toBeVisible();
  await page.locator('[data-row]').first().click();
  await expect(page.getByText('Selected: 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit tags', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move to a deck', exact: true })).toBeVisible();
  const first = await page.locator('[data-row]').first().boundingBox();
  const actions = await page.getByRole('button', { name: 'Delete', exact: true }).boundingBox();
  expect(first!.y).toBeGreaterThanOrEqual(actions!.y + actions!.height);
  await page.screenshot({ path: test.info().outputPath('selection-mobile.png'), fullPage: true });
});

test('Enter follows the vocabulary pair and preserves optional fields when folded', async ({
  page,
}) => {
  await stubApi(page);
  await page.goto('/notes/new?deckId=d3');
  const word = page.getByRole('textbox', { name: 'Word', exact: true });
  const translation = page.getByRole('textbox', { name: 'Translation', exact: true });
  await word.fill('Baum');
  await word.press('Enter');
  await expect(translation).toBeFocused();
  await translation.fill('tree');
  const context = page.getByRole('button', { name: 'Reading, definition and examples' });
  const definition = page.getByRole('textbox', { name: 'Definition' });
  await context.click();
  await definition.fill('A plant');
  await context.click();
  await expect(context).toContainText('Has details');
  await context.click();
  await expect(definition).toHaveValue('A plant');
});

test('Enter adds a complete Import pair and returns to the first field', async ({ page }) => {
  await stubApi(page);
  await page.goto('/import?deckId=d3');
  const word = page.getByRole('textbox', { name: 'Word', exact: true });
  const translation = page.getByRole('textbox', { name: 'Translation', exact: true });
  await word.fill('Baum');
  await word.press('Enter');
  await expect(translation).toBeFocused();
  await translation.press('Enter');
  await expect(word).toHaveValue('Baum');
  await translation.fill('tree');
  await translation.press('Enter');
  await expect(word).toBeFocused();
  await expect(page.getByLabel('Your list')).toHaveValue('Baum\ttree');
});

for (const storedLocale of ['en', 'ru'] as const) {
  test(`import explains fields, adds separate word/translation and previews cloze in ${storedLocale}`, async ({
    page,
  }) => {
    await setup(page, storedLocale);
    await page.route('**/api/notes/duplicates', (route) =>
      route.fulfill({ json: { matches: [] } }),
    );
    await page.goto('/import?deckId=d3');
    await page
      .getByRole('textbox', { name: locale === 'en' ? 'Word' : 'Слово', exact: true })
      .fill('Haus');
    await page
      .getByRole('textbox', { name: locale === 'en' ? 'Translation' : 'Перевод', exact: true })
      .fill('house');
    await page
      .getByRole('button', {
        name: locale === 'en' ? 'Add to the list' : 'Добавить в список',
        exact: true,
      })
      .click();
    await page
      .getByRole('button', {
        name: locale === 'en' ? 'Preview import' : 'Проверить перед импортом',
      })
      .click();
    await expect(page.locator('[data-import-row]')).toContainText('Haus');
    await expect(page.locator('[data-import-row]')).toContainText('house');
    await page.goto('/import?deckId=d3');
    await page
      .getByRole('combobox', { name: locale === 'en' ? 'Note type' : 'Тип записи', exact: true })
      .selectOption('cloze');
    await page.locator('textarea').fill('Ich {{lerne}} Deutsch.');
    await page
      .getByRole('button', {
        name: locale === 'en' ? 'Preview import' : 'Проверить перед импортом',
      })
      .click();
    await page
      .getByRole('button', {
        name: locale === 'en' ? 'Preview the cards' : 'Посмотреть карточки',
        exact: true,
        expanded: false,
      })
      .click();
    await expect(page.getByText('Ich [...] Deutsch.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: test.info().outputPath(`cloze-${storedLocale}.png`),
      fullPage: true,
    });
  });
}

test('Safari toolbar measurements do not move the fixed bar; blur restores it after stale keyboard geometry', async ({
  page,
}) => {
  await setup(page);
  await page.goto('/notes/mobile');
  const nav = page.locator('[data-g="tabbar"]');
  const original = await nav.boundingBox();
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', {
      configurable: true,
      value: innerHeight - 180,
    });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect(nav).toBeVisible();
  expect((await nav.boundingBox())!.y).toBe(original!.y);
  await page.getByRole('textbox', { name: 'Translation', exact: true }).focus();
  await expect(nav).toBeHidden();
  await page.getByRole('textbox', { name: 'Translation', exact: true }).blur();
  await expect(nav).toBeVisible();
  await expect.poll(async () => (await nav.boundingBox())?.y).toBe(original!.y);
});

test('Restart learning retries one reset, preserves the draft and returns to Studying', async ({
  page,
}) => {
  const { stored } = await setup(page);
  const ids: string[] = [];
  await page.route('**/api/notes/mobile/study-again', async (route) => {
    ids.push(route.request().postDataJSON().id);
    if (ids.length === 1)
      return route.fulfill({
        status: 500,
        json: { error: { code: 'internal_error', status: 500, correlationId: 'test' } },
      });
    return route.fulfill({
      json: {
        note: { ...stored(), status: 'active' },
        cards: [
          {
            id: 'card',
            direction: 'recognition',
            slot: 0,
            reps: 0,
            state: 'new',
            due: new Date().toISOString(),
          },
        ],
      },
    });
  });
  await page.goto('/notes/mobile');
  const field = page.getByRole('textbox', { name: 'Translation', exact: true });
  await field.fill('retained during restart');
  await page.getByRole('button', { name: 'Mark as known', exact: true }).click();
  await page.getByRole('button', { name: 'Restart learning', expanded: false }).click();
  const again = page
    .getByRole('button', { name: 'Restart learning', exact: true })
    .and(page.locator(':not([aria-expanded])'));
  await expect(again).toBeEnabled();
  await again.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await again.click();
  await expect(
    page.getByLabel('Study status').getByText('Studying', { exact: true }),
  ).toBeVisible();
  await expect(field).toHaveValue('retained during restart');
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});
