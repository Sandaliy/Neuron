import { expect, test } from '@playwright/test';

import { decksWithSettings, useFixtures, usePreferences } from './fixtures';
import { useProgressFixture } from './progress-fixture';

test('shows measured progress and changes the attribution group', async ({ page }) => {
  await usePreferences(page, { theme: 'dark', locale: 'en' });
  await useFixtures(page);
  await useProgressFixture(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Today' })).toBeChecked();
  await expect(page.getByText('12.5', { exact: true })).toBeVisible();
  await expect(page.getByText('92%', { exact: true })).toBeVisible();
  await expect(page.getByText('2-day streak')).toBeVisible();
  await expect(page.getByText('20 of 30 days studied')).toBeVisible();
  const calendar = page.getByRole('button', { name: 'Calendar' });
  const days = page.getByRole('group', { name: 'Answers by day' });
  await expect(days).toBeHidden();
  await calendar.click();
  await expect(days.getByRole('button')).toHaveCount(30);
  const yesterday = days.getByRole('button', { name: 'Nov 29 · 28 answers' });
  await yesterday.click();
  await expect(yesterday).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Nov 29 · 28 answers').last()).toBeVisible();
  await yesterday.press('ArrowLeft');
  await expect(days.getByRole('button', { name: 'Nov 28 · 0 answers' })).toBeFocused();
  await calendar.click();
  await expect(days).toBeHidden();
  await page.getByRole('radio', { name: '30 days' }).press('Space');
  await expect(page.getByText('124.2', { exact: true })).toBeVisible();
  await expect(page.getByText('About 11.5 min over budget.')).toBeVisible();
  await page.getByRole('button', { name: 'Review details' }).click();
  await expect(page.getByText('Recalled 89% · 268 of 300 review attempts').first()).toBeVisible();
  await page
    .getByRole('button', { name: 'Dec 1 · estimated 7.7 min · planned 15 min' })
    .press('Enter');
  const workload = page.getByRole('region', { name: 'Workload ahead' });
  await expect(workload.getByText('Reviews fit your plan.')).toBeVisible();
  await expect(workload.getByText('Estimated review', { exact: true })).toBeVisible();
  await expect(workload.getByText('7.7 min', { exact: true })).toBeVisible();
  await expect(workload.getByText('Planned', { exact: true })).toBeVisible();
  await expect(workload.getByText('15 min', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Overdue and recall' }).click();
  await expect(page.getByText('Estimated to clear by Dec 2', { exact: false })).toBeVisible();
  await page.getByRole('combobox', { name: 'Group progress by' }).selectOption('source');
  await expect(page.getByText('Lesson one')).toBeVisible();
  await page.getByRole('button', { name: 'Learning plan' }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page).toHaveURL(/progress$/);
});

test('keeps Progress compact before the first study session', async ({ page }) => {
  await useFixtures(page);
  await useProgressFixture(page, true);
  await page.goto('/progress');
  await expect(page.getByText('Start a streak')).toBeVisible();
  await expect(page.getByText('No study activity in this period.')).toBeVisible();
  await expect(page.getByText('No reviews expected over the next seven days.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review details' })).toHaveCount(0);
});

test('keeps unsaved minutes when switching days or cancelling navigation', async ({ page }) => {
  await useFixtures(page);
  await page.goto('/settings/learning-plan');
  const monday = page.getByLabel('Monday', { exact: true });
  const carry = page.getByRole('switch', { name: 'Carry over unused minutes' });
  await expect(carry).toBeVisible();
  const top = () => carry.evaluate((element) => element.getBoundingClientRect().top);
  const before = await top();
  await monday.fill('25');
  await expect(page.getByText('145 min/week')).toBeVisible();
  expect(await top()).toBe(before);
  await monday.fill('1441');
  await page.getByRole('button', { name: 'Wednesday · 15 min' }).click();
  await expect(page.getByText(/Monday needs a whole number/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /Monday needs/ }).click();
  await monday.fill('25');
  const leave = page.getByRole('link', { name: 'Library', exact: true });
  await leave.click();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(monday).toHaveValue('25');
  await leave.click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test('validates and saves the weekday plan and language shares', async ({ page }) => {
  await useFixtures(page, {
    decks: decksWithSettings({
      d3: { targetLanguage: 'de' },
      d4: { targetLanguage: 'de' },
      d5: { targetLanguage: 'de' },
      d7: { targetLanguage: 'en' },
    }),
  });
  let saved: unknown;
  await page.route(
    (url) => url.pathname === '/api/account',
    async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      saved = route.request().postDataJSON();
      return route.fulfill({ json: {} });
    },
  );
  await page.goto('/settings');
  const plan = page.getByRole('link', { name: 'Learning plan Study time by day and language' });
  await expect(plan).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Account', exact: true })).toHaveCount(0);
  const account = page.getByRole('region', { name: 'Account', exact: true });
  await account.scrollIntoViewIfNeeded();
  await expect(account).toBeInViewport();
  await plan.click();
  await expect(
    page.getByRole('group', { name: 'Minutes by day' }).getByRole('button').first(),
  ).toHaveAccessibleName('Monday · 15 min');
  const copyWeekdays = page.getByRole('button', { name: 'Apply to Monday–Friday' });
  await expect(copyWeekdays).toBeDisabled();
  await page.getByRole('button', { name: 'Add 5 minutes' }).click();
  await expect(copyWeekdays).toBeEnabled();
  await expect(page.getByLabel('Monday', { exact: true })).toHaveValue('20');
  await page.getByLabel('Monday', { exact: true }).fill('22');
  await copyWeekdays.click();
  await expect(copyWeekdays).toBeDisabled();
  await page.getByRole('button', { name: 'Tuesday · 22 min' }).click();
  await expect(page.getByLabel('Tuesday', { exact: true })).toHaveValue('22');
  await page.getByRole('button', { name: 'Monday · 22 min' }).click();
  const carry = page.getByRole('switch', { name: 'Carry over unused minutes' });
  await carry.click();
  const mode = page.getByRole('radio', { name: 'Split by language' });
  await mode.focus();
  await mode.press('Space');
  const submit = page.getByRole('button', { name: 'Save', exact: true });
  await page.getByLabel('German (%)', { exact: true }).fill('70');
  const share = page.getByRole('slider', { name: 'Adjust German share' });
  await expect(share).toHaveValue('70');
  await share.press('ArrowLeft');
  await expect(page.getByLabel('German (%)', { exact: true })).toHaveValue('69');
  await share.press('ArrowRight');
  const english = page.getByLabel('English (%)', { exact: true });
  await english.fill('40');
  await expect(page.getByText('Shares must add up to 100% or less.')).toBeVisible();
  await expect(submit).toBeDisabled();
  await english.fill('25');
  await expect(page.getByLabel('French (%)')).toHaveCount(0);
  await expect(page.getByText('5.5 min', { exact: true })).toBeVisible();
  await expect(page.getByText('Unassigned time · 5%')).toBeVisible();
  await submit.click();
  await expect
    .poll(() => saved)
    .toEqual({
      learningPlan: {
        minutesByWeekday: [30, 22, 22, 22, 22, 22, 30],
        allowCarryOver: false,
        languageShares: { de: 70, en: 25 },
      },
    });
});

test('language share changes across 100% keep the bottom of the editor in place', async ({
  page,
}) => {
  await usePreferences(page, { theme: 'dark', locale: 'en' });
  await useFixtures(page, {
    decks: decksWithSettings({ d3: { targetLanguage: 'de' }, d7: { targetLanguage: 'en' } }),
  });
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto('/settings/learning-plan');
  await page.getByText('Split by language', { exact: true }).click();
  await page.getByLabel('German (%)', { exact: true }).fill('59');
  await page.getByLabel('English (%)', { exact: true }).fill('40');
  const share = page.getByRole('slider', { name: 'Adjust German share' });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await share.focus();
  const geometry = () =>
    share.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      position: window.scrollY,
      extent: document.documentElement.scrollHeight,
    }));
  const before = await geometry();
  expect(before.position).toBeGreaterThan(0);
  await share.press('ArrowRight');
  await expect(page.getByText('100% assigned')).toBeVisible();
  expect(await geometry()).toEqual(before);
  await share.press('ArrowRight');
  await expect(page.getByText('Shares must add up to 100% or less.')).toBeVisible();
  expect(await geometry()).toEqual(before);

  const track = (await share.boundingBox())!;
  const y = track.y + track.height / 2;
  await page.mouse.move(track.x + track.width * 0.6, y);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.3, y + 9, { steps: 6 });
  await page.mouse.up();
  expect(Number(await share.inputValue())).toBeLessThan(59);
  expect(await geometry()).toEqual(before);
});

test('opens the current Card and marks a cancelled answer in history', async ({ page }) => {
  const at = '2026-11-28T12:00:00.000Z';
  const id = (value: number) => `01900000-0000-7000-8000-${String(value).padStart(12, '0')}`;
  const deckId = id(100);
  await useFixtures(page, {
    decks: [
      {
        id: deckId,
        name: 'German',
        kind: 'deck',
        parentId: null,
        path: [],
        children: [],
        due: 0,
        fresh: 0,
        noteCount: 1,
        position: 0,
        rev: 1,
        createdAt: at,
        updatedAt: at,
        settings: { targetLanguage: 'de', nativeLanguage: 'en' },
      },
    ],
  });
  const note = {
    id: id(101),
    deckId,
    noteType: 'vocab',
    fields: { term: 'Sorgfalt', translation: 'care' },
    tags: [],
    rank: null,
    source: null,
    status: 'active',
    importBatchId: null,
    rev: 2,
    createdAt: at,
    updatedAt: at,
  };
  const card = {
    id: id(102),
    noteId: note.id,
    deckId: note.deckId,
    direction: 'recognition',
    slot: 0,
    state: 'review',
    due: at,
    lastReview: at,
    stability: 12,
    difficulty: 4,
    reps: 3,
    lapses: 1,
    learningStep: 0,
    suspendedAt: null,
    unlockedAt: at,
    updatedAt: at,
    rev: 2,
  };
  await page.route(
    (url) => url.pathname === `/api/notes/${note.id}`,
    (route) => route.fulfill({ json: { note, cards: [card] } }),
  );
  await page.route(
    (url) => url.pathname === `/api/study/history/${card.id}`,
    (route) =>
      route.fulfill({
        json: {
          card,
          hasMore: false,
          history: [
            {
              id: id(103),
              at,
              kind: 'undone',
              rating: 'again',
              stateBefore: 'review',
              dueAfter: at,
              durationMs: 9000,
            },
          ],
        },
      }),
  );
  await page.goto(`/notes/${note.id}?deckId=${deckId}`);
  const history = page.getByRole('button', { name: 'Card history', exact: true });
  await history.click();
  await expect(page.getByText('Again (undone)')).toBeVisible();
});
