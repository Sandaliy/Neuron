import { expect, test } from '@playwright/test';

import { advancePractice } from '@neuron/shared';
import type { PracticeRun } from '@neuron/shared';

import {
  reviewAcknowledgement,
  manyDecks,
  useFixtures,
  usePreferences,
  waitForPracticeSave,
} from './fixtures';

import type { Page } from '@playwright/test';

async function expectTab(page: Page, name: string) {
  const bar = page.locator('[data-g="tabbar"]');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  const tab = bar.getByRole('link', { name, exact: true });
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect
    .poll(async () => {
      const pill = await bar.locator('[data-slot="tab-pill"]').boundingBox();
      const target = await tab.boundingBox();
      return Math.abs(pill!.x + pill!.width / 2 - target!.x - target!.width / 2);
    })
    .toBeLessThanOrEqual(1);
}

for (const theme of ['dark', 'light']) {
  test(`tabs follow direct destinations, nested screens and history in ${theme}`, async ({
    page,
  }, info) => {
    await usePreferences(page, { locale: 'en', theme });
    await useFixtures(page);
    await page.route('**/api/decks/*/practice', (route) =>
      route.fulfill({ json: { run: null, version: 0 } }),
    );
    await page.route('**/api/notes/n1', (route) =>
      route.fulfill({ json: { note: { ...words[0], id: 'n1', deckId: 'd3' }, cards: [] } }),
    );
    for (const [path, name, heading] of [
      ['/', 'Today', 'Today'],
      ['/settings', 'Settings', 'Settings'],
      ['/library', 'Library', 'Library'],
      ['/library?folderId=d1', 'Library', 'Deutsch'],
      ['/library/deleted', 'Library', 'Deleted'],
      ['/notes?deckId=d3', 'Library', 'Verben mit Dativ'],
      ['/notes/n1', 'Library', 'Note'],
      ['/notes/new?deckId=d3', 'Library', 'New note'],
      ['/import?deckId=d3', 'Library', 'Import'],
    ] as const) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { level: 1, name: heading, exact: true }),
      ).toBeVisible();
      await expectTab(page, name);
      if (path.startsWith('/import') || path === '/notes?deckId=d3') {
        await page.screenshot({
          path: info.outputPath(`${theme}-${path.startsWith('/import') ? 'import' : 'notes'}.png`),
          animations: 'disabled',
        });
      }
    }
    await page.getByRole('link', { name: 'Today', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    await expectTab(page, 'Today');
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await expectTab(page, 'Settings');
    await page.goBack();
    await expectTab(page, 'Today');
    await page.goBack();
    await expectTab(page, 'Library');
    await page.goForward();
    await expectTab(page, 'Today');
  });
}

test('changing setup cancels an expired Study start instead of entering the previous plan', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark', glass: 'off' });
  await useFixtures(page);
  await page.clock.install();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route('**/api/study/session', async (route) => {
    reads++;
    if (reads === 2) await held;
    await route.fallback();
  });
  await page.goto('/');
  const study = page.getByRole('button', { name: 'Study', exact: true });
  await expect(study).toBeEnabled();
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await page.clock.fastForward(16_000);
  await study.click();
  await expect.poll(() => reads).toBe(2);
  await expect(study).toBeDisabled();
  await page.getByRole('combobox', { name: 'Study mode', exact: true }).selectOption('recognition');
  await expect(study).toBeEnabled();
  release();
  await expect.poll(() => reads).toBe(3);
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('combobox', { name: 'Study mode', exact: true })).toHaveValue(
    'recognition',
  );
});

test('new destinations start at the top and history restores the Library position', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark', glass: 'off' });
  await useFixtures(page, { decks: manyDecks(80) });
  await page.goto('/library');
  await expect(page.getByRole('button', { name: 'Deck 1', exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1200);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1200);
});

test('rapid tab changes settle on the visible destination', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.goto('/library');
  for (let cycle = 0; cycle < 3; cycle++) {
    for (const name of ['Settings', 'Library', 'Today']) {
      await page
        .getByRole('link', { name, exact: true })
        .evaluate((link: HTMLAnchorElement) => link.click());
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await expectTab(page, 'Today');
  }
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expectTab(page, 'Settings');
});

test('unsettled tab bursts keep the final route, screen and tab together', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  let signOuts = 0;
  page.on('request', (request) => {
    if (request.url().includes('/sign-out')) signOuts++;
  });
  await page.goto('/library');
  await expectTab(page, 'Library');
  for (const final of ['Settings', 'Library', 'Today']) {
    await page.evaluate((final) => {
      for (const name of ['Today', 'Settings', 'Library', 'Settings', 'Today', final]) {
        const link = [...document.querySelectorAll<HTMLAnchorElement>('[data-tab]')].find(
          (item) => item.textContent === name,
        );
        link?.click();
      }
    }, final);
    await expect(page.getByRole('heading', { name: final, exact: true, level: 1 })).toBeVisible();
    await expectTab(page, final);
  }
  expect(signOuts).toBe(0);
});

test('Study owns a Back entry after earlier Import and collection visits', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'light' });
  await useFixtures(page);
  await page.goto('/import?deckId=d3');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expectTab(page, 'Today');
  await page.goForward();
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
});

test('Study drafts survive tab and history visits; one-off time ends with the session', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  // Slow cold route modules so clicking a tab cannot stand in for a committed visit.
  await page.route(/\/assets\/(?:library|settings)-[^/]+\.js$/, async (route) => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 300);
    });
    await route.continue();
  });
  await page.goto('/');
  const setup = page.getByRole('button', { name: 'Study setup', exact: true });
  await setup.click();
  await page.getByRole('combobox', { name: 'Time for this session' }).selectOption('10');
  await page.getByRole('combobox', { name: 'Study mode' }).selectOption('recognition');
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expectTab(page, 'Library');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expectTab(page, 'Settings');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expectTab(page, 'Library');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expectTab(page, 'Today');
  await expect(setup).toHaveAttribute('aria-expanded', 'false');
  await setup.click();
  await expect(page.getByRole('combobox', { name: 'Time for this session' })).toHaveValue('10');
  await expect(page.getByRole('combobox', { name: 'Study mode' })).toHaveValue('recognition');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expectTab(page, 'Today');
  await expect(setup).toHaveAttribute('aria-expanded', 'false');
  await setup.click();
  await expect(page.getByRole('combobox', { name: 'Time for this session' })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Study mode' })).toHaveValue('recognition');
});

test('a direct learning address exits to its own entry screen', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'light' });
  await useFixtures(page);
  await page.goto('/import');
  await page.goto('/?learning=study');
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expectTab(page, 'Today');
});

test('native Back protects an uncommitted Review and returns to Today after its local commit', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const response = page.waitForResponse('**/api/study/session');
  await page.goto('/');
  const card: Record<string, unknown> = (await (await response).json()).cards[0];
  await page.route('**/api/reviews', async (route) => {
    await held;
    await route.fulfill({
      json: {
        ...reviewAcknowledgement(route),
        card: { ...card, state: 'review', reps: 1, due: '2027-01-01T00:00:00Z' },
      },
    });
  });
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === 'review-outbox') throw new DOMException('full', 'QuotaExceededError');
      return add.call(this, value, key);
    };
    Object.assign(window, {
      restoreReviewStorage: () => {
        IDBObjectStore.prototype.add = add;
      },
    });
  });
  await page.getByRole('button', { name: 'Show answer', exact: true }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await expect(
    page.getByText('Answer not saved on this device. Retry before leaving Study.').first(),
  ).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset['historyRestores'] = '0';
    window.addEventListener('popstate', () => {
      document.documentElement.dataset['historyRestores'] = String(
        Number(document.documentElement.dataset['historyRestores']) + 1,
      );
    });
  });
  await page.goBack();
  await expect(
    page.getByText('Wait for the answer to save on this device, or retry the failed save.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect.poll(() => page.locator('html').getAttribute('data-history-restores')).toBe('2');
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await expect(page).toHaveURL(/learning=study/);
  await page.evaluate(() =>
    (window as unknown as { restoreReviewStorage: () => void }).restoreReviewStorage(),
  );
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expectTab(page, 'Today');
  release();
});

for (const rejection of ['transport', 'not_authenticated', 'password_change_required'] as const) {
  test(`session gate distinguishes ${rejection} during navigation`, async ({ page }) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await useFixtures(page);
    await page.clock.install();
    await page.goto('/library');
    await expectTab(page, 'Library');
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/account', async (route) => {
      // Revalidation may start when the clock advances, before the click.
      await held;
      return rejection === 'transport'
        ? route.abort('failed')
        : route.fulfill({
            status: rejection === 'not_authenticated' ? 401 : 403,
            json: {
              error: {
                code: rejection,
                status: rejection === 'not_authenticated' ? 401 : 403,
                correlationId: 'acceptance-session',
              },
            },
          });
    });
    await page.clock.fastForward(31_000);
    try {
      await page.getByRole('link', { name: 'Settings', exact: true }).click();
    } finally {
      release();
    }
    if (rejection === 'transport') {
      await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
      await expectTab(page, 'Settings');
    } else
      await expect(page).toHaveURL(
        new RegExp(rejection === 'not_authenticated' ? '/sign-in$' : '/recovery/password$'),
      );
  });
}

const stamp = '2026-01-01T00:00:00.000Z';
const deckId = '01900000-0000-7000-8000-000000000901';
const leaf = {
  id: deckId,
  name: 'Words',
  kind: 'deck',
  parentId: 'folder',
  path: ['folder'],
  children: [],
  due: 0,
  fresh: 2,
  noteCount: 2,
  settings: null,
};
const folder = {
  ...leaf,
  id: 'folder',
  name: 'German',
  kind: 'folder',
  parentId: null,
  path: [],
  children: [leaf],
};
const words = [1, 2].map((n) => ({
  id: `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`,
  deckId,
  noteType: 'vocab' as const,
  fields: { term: `Wort ${n}`, translation: `Word ${n}` },
  tags: [],
  status: 'active' as const,
  source: null,
  rank: null,
  importBatchId: null,
  createdAt: stamp,
  updatedAt: stamp,
  rev: 1,
}));

test('nested Back actions clear menus and pending edits reach the same Deck', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [folder], notes: words, collectionDownload: false });
  let saved = words[0]!;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/notes/${saved.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON();
      await pending;
      saved = { ...saved, ...body };
    }
    await route.fulfill({ json: { note: saved, cards: [] } });
  });
  await page.goto('/library');
  await page.getByRole('button', { name: /^German 1 deck/ }).click();
  await page.getByRole('button', { name: 'Actions for Words', exact: true }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('[data-pressed]')).toHaveCount(0);
  await page.getByRole('button', { name: /^German 1 deck/ }).click();
  await page.getByRole('button', { name: /^Words 2 notes/ }).click();
  await page.locator('[data-row]').first().click();
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('Kept edit');
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeVisible();
  await expectTab(page, 'Library');
  release();
  await expect.poll(() => saved.fields.translation).toBe('Kept edit');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expectTab(page, 'Library');
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/notes\\?deckId=${deckId}$`));
  await page.getByRole('button', { name: 'German', exact: true }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test('new Note drafts survive cancelled tab and history navigation', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [folder], notes: words });
  await page.goto(`/notes?deckId=${deckId}`);
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  const term = page.getByRole('textbox', { name: 'Word', exact: true });
  await term.fill('Behalten');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(term).toHaveValue('Behalten');
  await expectTab(page, 'Library');
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(term).toHaveValue('Behalten');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expectTab(page, 'Settings');
});

test('saving a new Note leaves the draft without a discard prompt', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [folder], notes: words });
  let saved = words[0]!;
  await page.route('**/api/notes', (route) => {
    saved = { ...saved, ...route.request().postDataJSON() };
    return route.fulfill({ json: { note: saved, cards: [] } });
  });
  await page.route(/\/api\/notes\/[^/?]+$/, (route) =>
    route.fulfill({ json: { note: saved, cards: [] } }),
  );
  await page.goto(`/notes/new?deckId=${deckId}`);
  await page.getByRole('textbox', { name: 'Word', exact: true }).fill('Gespeichert');
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('Saved');
  // This Deck is not in the (empty) download, so the save goes to the server.
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/notes',
  );
  await page.getByRole('button', { name: 'Save the note', exact: true }).click();
  await posted;
  await expect(page).toHaveURL(new RegExp(`/notes/${saved.id}$`));
  await expect(page.getByRole('textbox', { name: 'Word', exact: true })).toHaveValue('Gespeichert');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectTab(page, 'Library');
});

test('failed autosaves and unapplied conversions retain their drafts when navigation is cancelled', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'light' });
  await useFixtures(page, { decks: [folder], notes: words, collectionDownload: false });
  let saved = words[0]!;
  let fail = true;
  await page.route(`**/api/notes/${saved.id}`, (route) => {
    if (route.request().method() === 'PATCH') {
      if (fail) return route.fulfill({ status: 500, json: { error: { code: 'internal_error' } } });
      saved = { ...saved, ...route.request().postDataJSON() };
    }
    return route.fulfill({ json: { note: saved, cards: [] } });
  });
  await page.goto(`/notes/${saved.id}`);
  const translation = page.getByRole('textbox', { name: 'Translation', exact: true });
  await translation.fill('Retained after failure');
  await expect(page.getByRole('button', { name: /Not saved/ })).toBeVisible();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(translation).toHaveValue('Retained after failure');
  fail = false;
  await page.getByRole('button', { name: /Not saved/ }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Question', exact: true }).press('Space');
  await page.getByRole('textbox', { name: 'Front', exact: true }).fill('Unapplied question');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('textbox', { name: 'Front', exact: true })).toHaveValue(
    'Unapplied question',
  );
  expect(saved.fields.translation).toBe('Retained after failure');
  expect(saved.noteType).toBe('vocab');
});

test('rapid Practice entry taps keep the first route and its setup intent together', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [folder], notes: words });
  let run: PracticeRun | null = null;
  let version = 0;
  await page.route(`**/api/decks/${deckId}/practice`, (route) => {
    if (route.request().method() === 'POST') {
      run = advancePractice(run, route.request().postDataJSON(), words);
      version++;
    }
    return route.fulfill({ json: { run, version } });
  });
  await page.goto(`/notes?deckId=${deckId}`);
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await waitForPracticeSave(page);
  await page.getByRole('button', { name: 'Exit Practice', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume practice', exact: true })).toBeVisible();
  // Resolve accessible names before dispatch so both taps still share one turn.
  await page.evaluate(
    ([setup, resume]) => {
      (setup as HTMLButtonElement).click();
      (resume as HTMLButtonElement).click();
    },
    [
      await page.getByRole('button', { name: 'Practice setup', exact: true }).elementHandle(),
      await page.getByRole('button', { name: 'Resume practice', exact: true }).elementHandle(),
    ],
  );
  await expect(page).toHaveURL(/entry=setup/);
  await expect(page.getByRole('button', { name: 'Word', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show answer', exact: true })).toHaveCount(0);
});

test('Practice returns to the Deck position and resumes classified progress after switching tabs', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  const pool = Array.from({ length: 30 }, (_, index) => ({
    ...words[index % 2]!,
    id: `01900000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
    fields: { term: `Wort ${index + 1}`, translation: `Word ${index + 1}` },
  }));
  await useFixtures(page, { decks: [folder], notes: pool });
  let run: PracticeRun | null = null;
  let version = 0;
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(new URL(request.url()).pathname);
  });
  await page.route(`**/api/decks/${deckId}/practice`, (route) => {
    if (route.request().method() === 'POST') {
      run = advancePractice(run, route.request().postDataJSON(), pool);
      version++;
    }
    return route.fulfill({ json: { run, version } });
  });
  await page.goto(`/notes?deckId=${deckId}`);
  const start = page.getByRole('button', { name: 'Start practice', exact: true });
  await expect(start).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 160));
  await start.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(0);
  await start.click();
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await expect(page.locator('[data-g="tabbar"]')).toBeHidden();
  await page.getByRole('button', { name: 'Show answer', exact: true }).click();
  await page.getByRole('button', { name: 'Known', exact: true }).click();
  await waitForPracticeSave(page);
  await page.getByRole('button', { name: 'Exit Practice', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);
  await expectTab(page, 'Library');
  await page.goForward();
  await expect(page.locator('[data-learning-screen]')).toBeVisible();
  await expect(page.getByText('Wort 2', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await expectTab(page, 'Today');
  await page.goBack();
  await page.getByRole('button', { name: 'Resume practice', exact: true }).click();
  await expect(page.getByText('Wort 2', { exact: true })).toBeVisible();
  expect(run?.statuses[words[0]!.id]).toBe('known');
  expect(
    writes.every((path) => path.endsWith('/practice') || path.endsWith('/study/session')),
  ).toBe(true);
});

test('Study completion returns to Today with the correct tab', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'light' });
  await useFixtures(page);
  const session = page.waitForResponse('**/api/study/session');
  await page.goto('/');
  const plan = await (await session).json();
  await page.route('**/api/reviews', (route) =>
    route.fulfill({
      json: {
        card: { ...plan.cards[0], state: 'review', reps: 1, due: '2027-01-01T00:00:00.000Z' },
      },
    }),
  );
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.locator('[data-g="tabbar"]')).toBeHidden();
  await page.getByRole('button', { name: 'Show answer', exact: true }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expectTab(page, 'Today');
});

test('the tab pill moves with the press and never lags the screen it opens', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  // Record, frame by frame, which tab the pill is under and which screen is shown.
  await page.evaluate(() => {
    const frames: { pill: string; screen: string }[] = [];
    Object.assign(window, { tabFrames: frames });
    const bar = document.querySelector<HTMLElement>('[data-g="tabbar"]')!;
    const tick = () => {
      frames.push({
        pill: bar.style.getPropertyValue('--seg-index'),
        screen: document.querySelector('main h1')?.textContent ?? '',
      });
      if (frames.length < 90) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expectTab(page, 'Settings');
  const frames = await page.evaluate(
    () => (window as unknown as { tabFrames: { pill: string; screen: string }[] }).tabFrames,
  );
  const settingsShown = frames.findIndex((frame) => frame.screen === 'Settings');
  const pillMoved = frames.findIndex((frame) => frame.pill === '2');
  expect(settingsShown).toBeGreaterThanOrEqual(0);
  expect(pillMoved).toBeGreaterThanOrEqual(0);
  expect(pillMoved).toBeLessThanOrEqual(settingsShown);
  // Once moved, the pill never returns to Library.
  expect(frames.slice(pillMoved).every((frame) => frame.pill === '2')).toBe(true);
});

test('a browser Back does not replay the app Back animation; an in-app Back does', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.goto('/library');
  await page.getByRole('button', { name: /^Deutsch/ }).click();
  await expect(page.getByRole('heading', { name: 'Deutsch', exact: true })).toBeVisible();
  // The browser's own Back, like an iPhone edge swipe that Safari has already animated.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(page.locator('main[data-shell-content]')).not.toHaveAttribute(
    'data-arrival',
    'back',
  );
  await page.getByRole('button', { name: /^Deutsch/ }).click();
  await expect(page.getByRole('heading', { name: 'Deutsch', exact: true })).toBeVisible();
  // The header's Back is named for where it goes: a top-level Folder returns to Library.
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
});
