import { expect, test } from '@playwright/test';

import { useFixtures, usePreferences } from './fixtures';
import { useSpeech } from './speech-fixture';

const stamp = '2026-01-01T00:00:00Z';
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const deck = (n: number) => ({
  id: id(n),
  name: `Deck ${n}`,
  kind: 'deck',
  parentId: null,
  path: [],
  children: [],
  due: 0,
  fresh: 1,
  position: n,
  settings: {},
  createdAt: stamp,
  updatedAt: stamp,
  rev: 1,
});
const note = {
  id: id(10),
  deckId: id(1),
  noteType: 'basic',
  fields: { front: 'Question', back: 'Answer' },
  tags: [],
  status: 'active',
  source: null,
  rank: null,
  importBatchId: null,
  createdAt: stamp,
  updatedAt: stamp,
  rev: 1,
};
const card = {
  id: id(20),
  noteId: note.id,
  deckId: note.deckId,
  direction: 'recognition',
  slot: 0,
  state: 'new',
  stability: null,
  difficulty: null,
  due: stamp,
  lastReview: null,
  reps: 0,
  lapses: 0,
  learningStep: 0,
  suspendedAt: null,
  unlockedAt: stamp,
  updatedAt: stamp,
  rev: 1,
};

test('Study setup is visible, temporary, and gives a direct single-Deck skill action', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck(1)], notes: [note] });
  const bodies: { minutes?: number; direction?: string; deckIds?: string[] }[] = [];
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') writes.push(new URL(request.url()).pathname);
  });
  await page.route('**/api/study/session', (route) => {
    const body = route.request().postDataJSON();
    bodies.push(body);
    const available = !body.direction || body.direction === 'recognition';
    return route.fulfill({
      json: {
        cards: available ? [card] : [],
        notes: available ? [note] : [],
        nextDue: null,
        scopeDeckIds: [deck(1).id],
        deckSummaries: [{ deckId: deck(1).id, due: 0, fresh: available ? 1 : 0, nextDue: null }],
        availableCount: available ? 1 : 0,
        estimatedMinutes: 1,
        budgetMinutes: body.minutes ?? 20,
        reviewCount: 0,
        newCount: available ? 1 : 0,
        backlog: { active: false, overdueCount: 0, overdueMinutes: 0, budgetMinutes: 20 },
        newCards: {
          mode: 'automatic',
          admitted: available ? 1 : 0,
          allowed: 1,
          headroomMinutes: 20,
          marginalCost: 1,
          reason: 'withinBudget',
          overrideAvailable: false,
          limitedBy: null,
        },
      },
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Study setup', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(page.getByRole('combobox', { name: 'Study mode' })).not.toBeVisible();
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Deck 1', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Time for this session' })).toBeVisible();
  const mode = page.getByRole('combobox', { name: 'Study mode' });
  await expect(mode).toBeVisible();
  for (const label of ['Mixed', 'Recognition', 'Recall', 'Typing', 'Listening'])
    await expect(mode.getByRole('option', { name: label })).toBeAttached();
  await page.getByRole('combobox', { name: 'Time for this session' }).selectOption('5');
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await expect(mode).not.toBeVisible();
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Time for this session' })).toHaveValue('5');
  await mode.selectOption('production');
  await expect.poll(() => bodies.at(-1)).toMatchObject({ minutes: 5, direction: 'production' });
  await expect(page.getByText('Nothing ready in this mode')).toBeVisible();
  await page.getByRole('button', { name: 'Enable', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Typing' })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual([]);
  await mode.selectOption('recognition');
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.getByText('Question', { exact: true })).toBeVisible();
  expect(bodies.at(-1)).toMatchObject({ minutes: 5, direction: 'recognition' });
  expect(writes).toEqual([]);
});

test('multi-Deck Study mode explains missing skills without bulk editing', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck(1), deck(2)], notes: [note] });
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') writes.push(new URL(request.url()).pathname);
  });
  await page.route('**/api/study/session', (route) =>
    route.fulfill({
      json: {
        cards: [],
        notes: [],
        nextDue: null,
        scopeDeckIds: [deck(1).id, deck(2).id],
        deckSummaries: [],
        availableCount: 0,
        estimatedMinutes: 0,
        budgetMinutes: 20,
        reviewCount: 0,
        newCount: 0,
        backlog: { active: false, overdueCount: 0, overdueMinutes: 0, budgetMinutes: 20 },
        newCards: {
          mode: 'automatic',
          admitted: 0,
          allowed: 0,
          headroomMinutes: 20,
          marginalCost: 1,
          reason: 'withinBudget',
          overrideAvailable: false,
          limitedBy: null,
        },
      },
    }),
  );
  await page.goto('/');
  const caughtUp = page.getByRole('heading', { name: 'You are caught up', exact: true });
  await expect(caughtUp).toBeVisible();
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  const mode = page.getByRole('combobox', { name: 'Study mode' });
  await expect(
    page.locator('[data-disclosure-open="true"][data-moving="false"]').filter({ has: mode }),
  ).toBeVisible();
  const listeningPlan = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/study/session' &&
      response.request().postDataJSON()?.direction === 'listening' &&
      response.ok(),
  );
  await mode.selectOption('listening');
  await listeningPlan;
  await expect(caughtUp).toBeVisible();
  await expect(page.getByText('Listening off in 2 decks')).toBeVisible();
  await expect(page.getByText('Deck 1, Deck 2', { exact: true })).toBeVisible();
  const reviewDecks = page.getByRole('button', { name: 'Review decks', exact: true });
  // Visibility alone does not account for clipping by the opening disclosure.
  await expect(reviewDecks).toBeInViewport({ ratio: 1 });
  await reviewDecks.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deck 2', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(writes).toEqual([]);
});

test('Listening setup recovers a missing Deck language through existing settings and detects disappearing voices', async ({
  page,
}, info) => {
  await useSpeech(page);
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  const listeningDeck = {
    ...deck(1),
    settings: { ladder: [{ direction: 'listening', opensAtStability: 0 }] },
  };
  await useFixtures(page, { decks: [listeningDeck], notes: [note] });
  const patches: unknown[] = [];
  await page.route(`**/api/decks/${listeningDeck.id}`, (route) => {
    const body = route.request().postDataJSON();
    patches.push(body);
    Object.assign(listeningDeck.settings, body.settings);
    return route.fulfill({ json: { deck: { ...listeningDeck, settings: body.settings } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await page.getByRole('combobox', { name: 'Study mode' }).selectOption('listening');
  await expect(page.getByText(/Set a target language for Listening/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Language being learned', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Language being learned', exact: true })
    .selectOption('de');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
  expect(patches).toEqual([{ settings: { ...listeningDeck.settings, targetLanguage: 'de' } }]);
  await page.screenshot({ path: info.outputPath('listening-setup.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Study setup', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.evaluate(() => {
    window.speechSynthesis.getVoices = () => [];
    window.speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await expect(page.getByRole('button', { name: 'Study setup', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(page.getByText(/A usable voice for this language/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
});
