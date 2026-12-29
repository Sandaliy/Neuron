import { expect, test } from '@playwright/test';

import { advancePractice } from '@neuron/shared';
import type { PracticeRun } from '@neuron/shared';

import { reviewAcknowledgement, useFixtures, usePreferences } from './fixtures';
import { useSpeech } from './speech-fixture';

import type { Locator, Page } from '@playwright/test';

test.use({ video: process.env['POLISH_VIDEO'] === 'true' ? 'on' : 'off' });

const stamp = '2026-01-01T00:00:00Z';
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const deck = {
  id: id(1),
  name: 'Words',
  kind: 'deck',
  parentId: null,
  path: [],
  children: [],
  due: 0,
  fresh: 1,
  position: 0,
  settings: { targetLanguage: 'de' },
  createdAt: stamp,
  updatedAt: stamp,
  rev: 1,
};
const note = {
  id: id(2),
  deckId: deck.id,
  noteType: 'vocab',
  fields: { term: 'Sorgfalt', translation: 'care' },
  tags: [],
  status: 'active',
  source: null,
  rank: null,
  importBatchId: null,
  createdAt: stamp,
  updatedAt: stamp,
  rev: 1,
};
const base = {
  id: id(3),
  noteId: note.id,
  deckId: deck.id,
  direction: 'production',
  slot: 0,
  state: 'new',
  due: stamp,
  stability: null,
  difficulty: null,
  lastReview: null,
  reps: 0,
  lapses: 0,
  learningStep: 0,
  suspendedAt: null,
  unlockedAt: stamp,
  updatedAt: stamp,
  rev: 1,
};
const plan = (card: typeof base) => ({
  cards: [card],
  notes: [note],
  nextDue: null,
  scopeDeckIds: [deck.id],
  deckSummaries: [{ deckId: deck.id, due: 0, fresh: 1, nextDue: null }],
  availableCount: 1,
  estimatedMinutes: 1,
  budgetMinutes: 20,
  reviewCount: 0,
  newCount: 1,
  backlog: { active: false, overdueCount: 0, overdueMinutes: 0, budgetMinutes: 20 },
  newCards: {
    mode: 'automatic',
    admitted: 1,
    allowed: 1,
    headroomMinutes: 20,
    marginalCost: 1,
    reason: 'withinBudget',
    overrideAvailable: false,
    limitedBy: null,
  },
});

test('Study keeps a two-line prompt readable through repeated keyboard transitions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  const prompt = { ...note, fields: { ...note.fields, translation: 'care and attention' } };
  await useFixtures(page, { decks: [deck], notes: [prompt] });
  await page.route('**/api/study/session', (route) =>
    route.fulfill({ json: { ...plan(base), notes: [prompt] } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-top', '47px');
    document.documentElement.style.setProperty('--safe-bottom', '34px');
  });
  const input = page.getByLabel('Type your answer', { exact: true });
  const card = page.locator('.neu-learning-card');
  await expect(input).toBeVisible();
  await waitForFrame(page.locator('[data-shell-content]'));
  const initial = await card.boundingBox();
  for (const top of [0, 130]) {
    await input.focus();
    const opening = await card.evaluate(async (element, offset) => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: 405 },
        offsetTop: { configurable: true, value: offset },
      });
      viewport.dispatchEvent(new Event('resize'));
      const start = performance.now();
      const heights = [];
      const layouts = new Set<number>();
      const surface = element.querySelector('.neu-learning-surface')!;
      do {
        await new Promise(requestAnimationFrame);
        layouts.add(element.getBoundingClientRect().height);
        heights.push(surface.getBoundingClientRect().height);
      } while (performance.now() - start < 420);
      return { heights, layouts: layouts.size };
    }, top);
    const reading = (await card.locator('.neu-learning-reading').boundingBox())!;
    const word = (await card.locator('.neu-learning-prompt').boundingBox())!;
    expect(word.y).toBeGreaterThanOrEqual(Math.max(reading.y, top + 47) - 1);
    expect(word.y + word.height).toBeLessThanOrEqual(reading.y + reading.height + 1);
    const action = (await page.getByRole('button', { name: 'Show answer' }).boundingBox())!;
    const clearance = await page.evaluate(() =>
      parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--keyboard-accessory'),
      ),
    );
    expect(action.y + action.height).toBeLessThanOrEqual(top + 405 - clearance - 8);
    if ((await page.locator('html').getAttribute('data-keyboard-platform')) === 'ios') {
      expect(opening.layouts).toBeLessThanOrEqual(2);
      expect(new Set(opening.heights).size).toBeGreaterThan(2);
    }
    for (let i = 1; i < opening.heights.length; i++)
      expect(opening.heights[i]).toBeLessThanOrEqual(opening.heights[i - 1]! + 1);
    await input.fill('Sorg');
    await input.blur();
    const closing = await card.evaluate(async (element) => {
      const surface = element.querySelector('.neu-learning-surface')!;
      const heights = [surface.getBoundingClientRect().height];
      Object.defineProperties(visualViewport!, {
        height: { configurable: true, value: 812 },
        offsetTop: { configurable: true, value: 0 },
      });
      visualViewport!.dispatchEvent(new Event('resize'));
      const start = performance.now();
      do {
        await new Promise(requestAnimationFrame);
        heights.push(surface.getBoundingClientRect().height);
      } while (performance.now() - start < 550);
      return heights;
    });
    for (let i = 1; i < closing.length; i++)
      expect(closing[i]).toBeGreaterThanOrEqual(closing[i - 1]! - 1);
    expect(await card.boundingBox()).toEqual(initial);
    await expect(input).toHaveValue('Sorg');
  }
});

async function waitForFrame(frame: Locator) {
  await frame.evaluate(async (element) => {
    // The card surface and the frame share the keyboard timeline. Focus
    // and hover transitions on their children can be interrupted separately.
    const surface = element.querySelector('.neu-learning-surface');
    const moves = [...element.getAnimations(), ...(surface?.getAnimations() ?? [])];
    await Promise.all(moves.map((animation) => animation.finished));
  });
}

test('Study keeps the card stable on a held check and retains the draft after dismissal', async ({
  page,
  browserName,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  await page.route('**/api/study/session', (route) => route.fulfill({ json: plan(base) }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Type your answer', exact: true });
  await input.fill('Sorgfaltx');

  const setLoss = (loss: number) =>
    page.evaluate((pixels) => {
      Object.defineProperty(window.visualViewport!, 'height', {
        configurable: true,
        get: () => window.innerHeight - pixels,
      });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, loss);
  await setLoss(330);
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'open');
  const check = page.getByRole('button', { name: 'Check answer' });
  await check.click({ trial: true });
  const button = (await check.boundingBox())!;
  const card = page.locator('.neu-learning-card');
  const before = await card.boundingBox();
  const target = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  if (browserName === 'chromium' && page.viewportSize()!.width < 640) {
    const touch = await page.context().newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [target] });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...target, y: target.y - 65 }],
    });
    await expect(input).toBeFocused();
    expect(await card.boundingBox()).toEqual(before);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  } else {
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y - 65, { steps: 4 });
    await expect(input).toBeFocused();
    expect(await card.boundingBox()).toEqual(before);
    await page.mouse.up();
  }
  await expect(input).toHaveValue('Sorgfaltx');
  await input.blur();
  await setLoss(0);
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'closed');
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await expect(check).toBeEnabled({ timeout: 2000 });
  await check.click();
  await expect(page.getByRole('status')).toContainText('1 extra letter');
});

test('Practice after Study owns history through the Deck chooser and returns to completion', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  const otherDeck = { ...deck, id: id(30), name: 'Other words' };
  const second = {
    ...note,
    id: id(31),
    deckId: otherDeck.id,
    fields: { term: 'Baum', translation: 'tree' },
  };
  const cards = [base, { ...base, id: id(32), noteId: second.id, deckId: otherDeck.id }];
  await useFixtures(page, { decks: [deck, otherDeck], notes: [note, second] });
  await page.route('**/api/study/session', (route) =>
    route.fulfill({
      json: { ...plan(base), cards, notes: [note, second], availableCount: 2, newCount: 2 },
    }),
  );
  await page.route('**/api/reviews', (route) =>
    route.fulfill({
      json: {
        ...reviewAcknowledgement(route),
        card: cards.find((card) => card.id === route.request().postDataJSON().cardId),
      },
    }),
  );
  await page.route('**/api/decks/*/practice', (route) =>
    route.fulfill({ json: { run: null, version: 0 } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  for (let index = 0; index < 2; index++) {
    await page.getByRole('button', { name: 'Show answer', exact: true }).click();
    await page.getByRole('button', { name: /^Good / }).click();
  }
  await expect(page.getByRole('heading', { name: 'Session complete', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Other words', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Session complete', exact: true })).toBeVisible();
  await page.goForward();
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await page.getByRole('button', { name: 'Exit Practice', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Session complete', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
});

for (const screen of ['Study', 'Practice'] as const)
  for (const response of ['typing', 'listening'] as const)
    test(`${screen} ${response} reveal and Undo remain continuous across keyboard closure`, async ({
      page,
    }, info) => {
      await usePreferences(page, { locale: 'en', theme: 'dark', glass: 'full', glassScope: 'all' });
      await useSpeech(page);
      const second = { ...note, id: id(20), fields: { term: 'Baum', translation: 'tree' } };
      const direction = response === 'typing' ? 'production' : 'listening';
      const firstCard = { ...base, direction };
      await useFixtures(page, { decks: [deck], notes: [note, second] });
      if (screen === 'Study') {
        await page.route('**/api/study/session', (route) =>
          route.fulfill({
            json: {
              ...plan(base),
              cards: [firstCard, { ...firstCard, id: id(21), noteId: second.id }],
              notes: [note, second],
              availableCount: 2,
              newCount: 2,
            },
          }),
        );
        await page.route('**/api/reviews', (route) =>
          route.fulfill({ json: { ...reviewAcknowledgement(route), card: firstCard } }),
        );
        await page.route('**/api/reviews/undo', (route) =>
          route.fulfill({ json: { ...reviewAcknowledgement(route), card: firstCard } }),
        );
        await page.goto('/');
        await page.getByRole('button', { name: 'Study', exact: true }).click();
      } else {
        let run: PracticeRun | null = null;
        let version = 0;
        await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
          if (route.request().method() === 'POST') {
            run = advancePractice(run, route.request().postDataJSON(), [note, second]);
            version++;
          }
          return route.fulfill({ json: { run, version } });
        });
        await page.goto(`/notes?deckId=${deck.id}`);
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
        await page.getByRole('combobox', { name: 'Response mode' }).selectOption(response);
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      }
      if (process.env['POLISH_PROFILE'] === 'true') {
        const idle = await page.evaluate(async () => {
          const times: number[] = [];
          await new Promise<void>((resolve) => {
            const collect = (time: number) => {
              times.push(time);
              if (times.length < 20) requestAnimationFrame(collect);
              else resolve();
            };
            requestAnimationFrame(collect);
          });
          return {
            frames: times.length,
            ms: times.at(-1)! - times[0]!,
            animations: document.getAnimations().length,
          };
        });
        console.info(
          'idle-glass-frames',
          JSON.stringify({ browser: info.project.name, screen, response, ...idle }),
        );
      }
      await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
      const input = page.getByRole('textbox', { name: 'Type your answer', exact: true });
      await input.fill('Sorgfalt');
      const profile =
        process.env['POLISH_PROFILE'] === 'true' && info.project.name === 'phone-interaction'
          ? await page.context().newCDPSession(page)
          : undefined;
      if (profile) {
        await profile.send('Performance.enable');
        await profile.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      }
      const beforeMetrics = profile ? await profile.send('Performance.getMetrics') : undefined;
      await page.evaluate(() => {
        const full = window.innerHeight;
        Object.defineProperty(window.visualViewport!, 'height', {
          configurable: true,
          get: () => full - 270,
        });
        window.visualViewport!.dispatchEvent(new Event('resize'));
      });
      await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'open');
      await expect(page.locator('.neu-learning-surface')).toHaveCSS('backdrop-filter', 'none');
      await expect(page.locator('[data-collection-backdrop]')).not.toHaveCSS(
        'backdrop-filter',
        'none',
      );
      await beginLearningFrames(page);
      await input.press('Enter');
      await page.evaluate(() => {
        setTimeout(() => {
          Object.defineProperty(window.visualViewport!, 'height', {
            configurable: true,
            get: () => window.innerHeight,
          });
          window.visualViewport!.dispatchEvent(new Event('resize'));
        }, 250);
      });
      const reveal = await finishLearningFrames(page, 750);
      if (profile && beforeMetrics) {
        const after = await profile.send('Performance.getMetrics');
        const value = (metrics: typeof after, name: string) =>
          metrics.metrics.find((metric) => metric.name === name)?.value ?? 0;
        const gaps = reveal
          .slice(1)
          .map((frame, index) => frame.time - reveal[index]!.time)
          .filter((gap) => gap > 0);
        const report = {
          screen,
          response,
          cpuSlowdown: 4,
          frames: reveal.length,
          worstFrameMs: Math.max(...gaps),
          framesOver34ms: gaps.filter((gap) => gap > 34).length,
          layoutCount: value(after, 'LayoutCount') - value(beforeMetrics, 'LayoutCount'),
          layoutMs:
            (value(after, 'LayoutDuration') - value(beforeMetrics, 'LayoutDuration')) * 1000,
          scriptMs:
            (value(after, 'ScriptDuration') - value(beforeMetrics, 'ScriptDuration')) * 1000,
        };
        console.info('reveal-profile', JSON.stringify(report));
        await info.attach('reveal-profile', {
          body: JSON.stringify(report),
          contentType: 'application/json',
        });
        await profile.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await profile.detach();
      }
      await info.attach('reveal-frames', {
        body: JSON.stringify(reveal),
        contentType: 'application/json',
      });
      console.info(
        'reveal-motion',
        JSON.stringify({
          screen,
          response,
          browser: info.project.name,
          frames: reveal.length,
          worstFrameMs: Math.max(
            ...reveal.slice(1).map((frame, index) => frame.time - reveal[index]!.time),
          ),
          maximumCardJump: Math.max(
            ...reveal
              .slice(1)
              .map((frame, index) => Math.abs(frame.bottom - reveal[index]!.bottom)),
          ),
          maximumPromptJump: Math.max(
            ...reveal.slice(1).map((frame, index) => Math.abs(frame.top - reveal[index]!.top)),
          ),
        }),
      );
      const extent =
        Math.max(...reveal.map((frame) => frame.bottom)) -
        Math.min(...reveal.map((frame) => frame.bottom));
      const speeds = reveal
        .slice(1)
        .map(
          (frame, index) =>
            Math.abs(frame.bottom - reveal[index]!.bottom) / (frame.time - reveal[index]!.time),
        );
      // Bound travel by elapsed frame time, including WebKit's 30Hz sampling.
      // A discrete keyboard-layout jump fails this regardless of frame rate.
      if (page.viewportSize()!.width < 640) {
        expect(Math.max(...speeds)).toBeLessThan((extent * 4) / 340);
        expect(
          reveal.filter(
            (frame) =>
              frame.bottom > Math.min(...reveal.map((value) => value.bottom)) + 1 &&
              frame.bottom < Math.max(...reveal.map((value) => value.bottom)) - 1,
          ).length,
        ).toBeGreaterThan(1);
      } else {
        // Desktop has no compact native-keyboard band. Only the response row
        // changes height, while the outer reading surface remains anchored.
        expect(extent).toBeLessThanOrEqual(13);
      }
      const promptExtent =
        Math.max(...reveal.map((frame) => frame.top)) -
        Math.min(...reveal.map((frame) => frame.top));
      // Bound the actual trajectory by time, rather than a fixed pixel delta
      // that confuses a long sampled frame with a discrete layout jump.
      // The enter curve reaches approximately 4.3 times its mean velocity.
      for (let index = 1; index < reveal.length; index++) {
        const prior = reveal[index - 1]!;
        const frame = reveal[index]!;
        expect(Math.abs(frame.top - prior.top)).toBeLessThanOrEqual(
          (promptExtent * 5 * (frame.time - prior.time)) / 340 + 2,
        );
      }
      expect(
        reveal.every((frame) => !frame.text.includes('Baum') && !frame.text.includes('tree')),
      ).toBe(true);
      if (response === 'listening')
        await expect(page.locator('.neu-learning-reading')).not.toContainText(
          'Listen, then type the word',
        );
      await beginLearningFrames(page);
      await page
        .getByRole('button', {
          name: screen === 'Study' ? /^Good / : 'Known',
          exact: screen !== 'Study',
        })
        .click();
      const advance = await finishLearningFrames(page);
      expect(
        advance
          .filter((frame) =>
            frame.text.includes(response === 'listening' ? 'Listen, then' : 'tree'),
          )
          .every((frame) => !frame.text.includes('Sorgfalt') && !frame.answer),
      ).toBe(true);
      await beginLearningFrames(page);
      await page.getByRole('button', { name: 'Undo last answer', exact: true }).click();
      const undoFrames = await finishLearningFrames(page);
      await expect(page.locator('.neu-learning-reading')).not.toContainText('Baum');
      await expect(page.locator('.neu-spelling')).toHaveCount(0);
      await info.attach('learning-frames', {
        body: JSON.stringify({ reveal, advance, undoFrames }),
        contentType: 'application/json',
      });

      // Interrupt an actual typed reveal with grading and Undo before its
      // timeline completes. Direct activation avoids automation's stability
      // wait masking the repeated-tap sequence that a person can perform.
      if (screen === 'Practice')
        await page.getByRole('button', { name: 'Show answer', exact: true }).click();
      await page
        .getByRole('button', {
          name: screen === 'Study' ? /^Good / : 'Known',
          exact: screen !== 'Study',
        })
        .click();
      await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
      await page.getByRole('textbox', { name: 'Type your answer', exact: true }).fill('Baum');
      await beginLearningFrames(page);
      await page.evaluate((screen) => {
        Object.defineProperty(window.visualViewport!, 'height', {
          configurable: true,
          get: () => window.innerHeight - 270,
        });
        window.visualViewport!.dispatchEvent(new Event('resize'));
        const form = document.querySelector('.neu-response')!;
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        setTimeout(() => {
          const grade = [...document.querySelectorAll('button')].find((button) =>
            screen === 'Study'
              ? button.textContent?.startsWith('Good')
              : button.textContent === 'Known',
          );
          grade?.click();
        }, 50);
        setTimeout(() => {
          document.querySelector<HTMLButtonElement>('[aria-label="Undo last answer"]')?.click();
        }, 100);
        setTimeout(() => {
          Object.defineProperty(window.visualViewport!, 'height', {
            configurable: true,
            get: () => window.innerHeight,
          });
          window.visualViewport!.dispatchEvent(new Event('resize'));
        }, 250);
      }, screen);
      const interrupted = await finishLearningFrames(page);
      expect(
        interrupted.every(
          (frame) => !frame.text.includes('Sorgfalt') && !frame.text.includes('care'),
        ),
      ).toBe(true);
      await expect(
        page.getByRole('heading', { name: 'Session complete', exact: true }),
      ).toHaveCount(0);
      await expect(page.locator('.neu-spelling')).toHaveCount(0);
      await info.attach('interrupted-reveal-frames', {
        body: JSON.stringify(interrupted),
        contentType: 'application/json',
      });
    });

async function beginLearningFrames(page: Page) {
  await page.evaluate(async () => {
    const target = window as unknown as {
      learningFrames: {
        time: number;
        top: number;
        bottom: number;
        text: string;
        answer: boolean;
      }[];
      learningFrameRequest: number;
    };
    target.learningFrames = [];
    const sample = (time: number) => {
      const reading = document.querySelector('.neu-learning-reading');
      const prompt = document.querySelector('.neu-learning-prompt');
      if (reading && prompt) {
        const frame = {
          time,
          top: prompt.getBoundingClientRect().top,
          bottom: (
            reading.closest('.neu-learning-card')!.querySelector('.neu-learning-surface') ??
            reading.closest('.neu-learning-card')!
          ).getBoundingClientRect().bottom,
          text: reading.textContent ?? '',
          answer: !!reading.querySelector('.neu-learning-answer, .neu-answer-focused'),
        };
        const prior = target.learningFrames.at(-1);
        // Ignore duplicate callbacks for an unchanged frame. A change at the
        // same timestamp still counts as a jump.
        if (
          prior?.time !== frame.time ||
          prior.top !== frame.top ||
          prior.bottom !== frame.bottom ||
          prior.text !== frame.text ||
          prior.answer !== frame.answer
        )
          target.learningFrames.push(frame);
      }
      target.learningFrameRequest = requestAnimationFrame(sample);
    };
    await new Promise<void>((resolve) =>
      requestAnimationFrame((time) => {
        sample(time);
        resolve();
      }),
    );
  });
}
async function finishLearningFrames(page: Page, duration = 450) {
  return page.evaluate(async (duration) => {
    await new Promise((resolve) => setTimeout(resolve, duration));
    const target = window as unknown as {
      learningFrames: {
        time: number;
        top: number;
        bottom: number;
        text: string;
        answer: boolean;
      }[];
      learningFrameRequest: number;
    };
    cancelAnimationFrame(target.learningFrameRequest);
    return target.learningFrames;
  }, duration);
}

test('Today hides obsolete Ready state until a confirmed answer is reconciled', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  let confirmed = false;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/study/session', async (route) => {
    if (confirmed) await held;
    await route.fulfill({
      json: confirmed
        ? {
            ...plan(base),
            cards: [],
            availableCount: 0,
            newCount: 0,
            deckSummaries: [{ deckId: deck.id, due: 0, fresh: 0, nextDue: '2027-01-01T04:00:00Z' }],
            nextDue: '2027-01-01T04:00:00Z',
          }
        : plan(base),
    });
  });
  await page.route('**/api/decks', async (route) => {
    if (confirmed) await held;
    await route.fulfill({ json: { decks: [{ ...deck, fresh: confirmed ? 0 : 1 }] } });
  });
  await page.route('**/api/reviews', (route) => {
    confirmed = true;
    return route.fulfill({
      json: {
        ...reviewAcknowledgement(route),
        card: {
          ...base,
          state: 'review',
          due: '2027-01-01T04:00:00Z',
          stability: 10,
          difficulty: 5,
          lastReview: new Date().toISOString(),
          reps: 1,
        },
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good / }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').getByText('Updating plan…')).toBeVisible();
  await expect(page.getByText('Ready', { exact: true })).toHaveCount(0);
  await expect(page.getByText('You are caught up', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toHaveCount(0);
  release();
  await expect(page.getByText('You are caught up', { exact: true })).toBeVisible();
});

// These injected session cases isolate card behavior. The enabling test below
// separately exercises the shipped Note editor path into Study.
for (const reduced of [false, true])
  test(`given a production card, typed checking stays local and ratings stay explicit, reduced=${reduced}`, async ({
    page,
  }, info) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await useFixtures(page, { decks: [deck], notes: [note] });
    await page.route('**/api/study/session', (route) => route.fulfill({ json: plan(base) }));
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reviews: { rating: string }[] = [];
    await page.route('**/api/reviews', async (route) => {
      reviews.push(route.request().postDataJSON());
      await barrier;
      await route.fulfill({
        json: {
          ...reviewAcknowledgement(route),
          card: {
            ...base,
            state: 'review',
            due: '2027-01-01T04:00:00Z',
            stability: 10,
            difficulty: 5,
            reps: 1,
            lastReview: stamp,
          },
        },
      });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Study', exact: true }).click();
    const surface = page.locator('.neu-learning-card');
    await expect(surface).toBeVisible();
    await expect(page.locator('[data-shell-content]')).toHaveCSS('position', 'fixed');
    await page.evaluate(() => document.fonts.ready);
    const before = await surface.boundingBox();
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    await page.getByLabel('Type your answer').fill('Sorgfaltx');
    const started = Date.now();
    await page.getByLabel('Type your answer').press('Enter');
    await expect(page.getByText('1 extra letter', { exact: true })).toBeVisible();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(reviews).toEqual([]);
    await expect(page.getByText('Sorgfalt', { exact: true })).toBeVisible();
    const after = await surface.boundingBox();
    // With no keyboard occlusion, replacing Show answer with ratings keeps the card in place.
    expect(after).toEqual(before);
    expect(
      await page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath(`typed-${reduced}.png`) });
    await page.getByRole('button', { name: /^Hard / }).click();
    await expect(page.getByText('Session complete', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeEnabled();
    expect(reviews[0]!.rating).toBe('hard');
    release();
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeEnabled();
  });

test('given a listening card, missing and late voices preserve replay and reveal', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const speech = new EventTarget();
    Object.assign(speech, {
      getVoices: () => [],
      cancel: () => undefined,
      speak: (utterance: { lang: string }) => {
        document.documentElement.dataset['spokenLanguage'] = utterance.lang;
      },
    });
    Object.defineProperty(window, 'speechSynthesis', { value: speech, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
      configurable: true,
    });
  });
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  await page.route('**/api/study/session', (route) =>
    route.fulfill({ json: plan({ ...base, direction: 'listening' }) }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play audio' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeEnabled();
  await page.evaluate(() => {
    window.speechSynthesis.getVoices = () => [
      { lang: 'de-DE', name: 'German' } as SpeechSynthesisVoice,
    ];
    window.speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await page.getByRole('button', { name: 'Play audio' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-spoken-language', 'de-DE');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByText('Sorgfalt', { exact: true })).toBeVisible();
});

for (const screen of ['Study', 'Practice'] as const)
  test(`${screen} Listen to Type checks the heard term, keeps context hidden, and waits for an explicit decision`, async ({
    page,
  }, info) => {
    await useSpeech(page);
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await useFixtures(page, { decks: [deck], notes: [note] });
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST') writes.push(new URL(request.url()).pathname);
    });
    if (screen === 'Study') {
      await page.route('**/api/study/session', (route) =>
        route.fulfill({ json: plan({ ...base, direction: 'listening' }) }),
      );
      await page.route('**/api/reviews', (route) =>
        route.fulfill({ json: { ...reviewAcknowledgement(route), card: base } }),
      );
      await page.goto('/');
      await page.getByRole('button', { name: 'Study', exact: true }).click();
    } else {
      let run: PracticeRun | null = null;
      let version = 0;
      await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
        if (route.request().method() === 'POST') {
          run = advancePractice(run, route.request().postDataJSON(), [note]);
          version++;
        }
        return route.fulfill({ json: { run, version } });
      });
      await page.goto(`/notes?deckId=${deck.id}`);
      await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      await page.getByRole('combobox', { name: 'Response mode' }).selectOption('listening');
      const voices = page.getByRole('combobox', { name: /Voice on this device/ });
      await expect(voices).toHaveValue('de-DE|Alpha|alpha');
      await voices.selectOption('de-DE|Beta|beta');
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-spoken-voice', 'Beta');
      await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    }
    await expect(page.getByText('Sorgfalt', { exact: true })).toHaveCount(0);
    await expect(page.getByText('care', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Play audio', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-spoken-text', 'Sorgfalt');
    await page.evaluate(() => {
      document.documentElement.dataset['speechFail'] = 'true';
    });
    await page.getByRole('button', { name: 'Play audio', exact: true }).click();
    await expect(
      page.getByText('A usable voice for this language is not available yet.'),
    ).toBeVisible();
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    await page.getByRole('textbox', { name: 'Type your answer' }).fill('Sorgfaltx');
    if (screen === 'Study')
      await page.getByRole('textbox', { name: 'Type your answer' }).press('Enter');
    else await page.getByRole('button', { name: 'Check answer', exact: true }).click();
    await expect(page.getByText('1 extra letter', { exact: true })).toBeVisible();
    await expect(page.getByText('Sorgfalt', { exact: true })).toBeVisible();
    await expect(page.getByText('care', { exact: true })).toBeVisible();
    await expect(page.getByText('Listen, then type the word', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play audio', exact: true })).toHaveCount(1);
    expect(writes.filter((path) => path.endsWith('/reviews'))).toHaveLength(0);
    await page.screenshot({
      path: info.outputPath(`listen-type-${screen}.png`),
      animations: 'disabled',
    });
    if (screen === 'Study') {
      for (const rating of ['Again', 'Hard', 'Good', 'Easy'])
        await expect(page.getByRole('button', { name: new RegExp(`^${rating} `) })).toBeEnabled();
      await page.getByRole('button', { name: /^Easy / }).click();
      await expect.poll(() => writes.filter((path) => path.endsWith('/reviews')).length).toBe(1);
    } else {
      await page.getByRole('button', { name: 'Known', exact: true }).click();
      expect(writes.every((path) => path.endsWith('/practice'))).toBe(true);
    }
    await expect(page.locator('html')).toHaveAttribute('data-speech-canceled', 'true');
  });

for (const direction of ['production', 'listening'] as const)
  test(`enabling ${direction} in the Note editor reaches Study`, async ({ page }) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await useFixtures(page, { decks: [deck], notes: [note] });
    const cards = [{ ...base, id: id(4), direction: 'recognition' }];
    let enabled = false;
    await page.route(`**/api/notes/${note.id}`, (route) =>
      route.fulfill({ json: { note, cards } }),
    );
    await page.route(`**/api/notes/${note.id}/cards`, (route) => {
      expect(route.request().postDataJSON()).toEqual({ direction });
      enabled = true;
      const card = { ...base, direction };
      cards.push(card);
      return route.fulfill({ json: { card } });
    });
    await page.route('**/api/study/session', (route) =>
      route.fulfill({
        json: enabled
          ? plan({ ...base, direction })
          : { ...plan(base), cards: [], availableCount: 0, newCount: 0 },
      }),
    );

    await page.goto(`/notes/${note.id}`);
    await page.getByText('Study directions', { exact: true }).click();
    await page
      .getByRole('button', {
        name: `Open ${direction === 'production' ? 'Typing' : 'Listening'} now`,
        exact: true,
      })
      .click();
    await expect.poll(() => enabled).toBe(true);
    await page.getByRole('link', { name: 'Today' }).click();
    await page.getByRole('button', { name: 'Study', exact: true }).click();
    await expect(
      page.getByRole(direction === 'production' ? 'textbox' : 'button', {
        name: direction === 'production' ? 'Type your answer' : 'Play audio',
      }),
    ).toBeVisible();
  });

test('the Note editor explains which directions are open, next and locked', async ({ page }) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  const recognition = {
    ...base,
    id: id(4),
    direction: 'recognition',
    state: 'review',
    stability: 6.7,
    difficulty: 5,
    lastReview: stamp,
    reps: 3,
  };
  const cards: Record<string, unknown>[] = [recognition];
  await page.route(`**/api/notes/${note.id}`, (route) => route.fulfill({ json: { note, cards } }));
  await page.goto(`/notes/${note.id}`);
  const section = page.getByRole('button', { name: /^Study directions/ });
  await expect(section).toContainText('Next: Recall');
  await section.click();
  const row = (direction: string) => page.locator(`[data-direction="${direction}"]`);
  await expect(row('recognition')).toHaveAttribute('data-direction-state', 'open');
  await expect(row('recognition')).toContainText('Studying');
  await expect(row('recall')).toContainText(
    'Opens when Recognition holds for 14 days. Now 6 of 14.',
  );
  await expect(row('production')).toContainText('Opens after Recall.');
  await expect(row('listening')).toContainText('Opens only by hand.');
  // An open direction has no action; every locked one can still be opened by hand.
  await expect(row('recognition').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Recall now', exact: true })).toBeEnabled();
});

test('opening a direction that progression opened a moment earlier refreshes quietly', async ({
  page,
}) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  const recognition = {
    ...base,
    id: id(4),
    direction: 'recognition',
    state: 'review',
    stability: 15,
    difficulty: 5,
    lastReview: stamp,
    reps: 4,
  };
  const cards: Record<string, unknown>[] = [recognition];
  let attempts = 0;
  await page.route(`**/api/notes/${note.id}`, (route) => route.fulfill({ json: { note, cards } }));
  await page.route(`**/api/notes/${note.id}/cards`, (route) => {
    attempts++;
    // The server opened recall from an answer while this request travelled.
    cards.push({ ...base, id: id(5), direction: 'recall', unlockReason: 'ladder' });
    return route.fulfill({
      status: 409,
      json: { error: { code: 'direction_unavailable', status: 409, correlationId: 'x' } },
    });
  });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole('button', { name: /^Study directions/ }).click();
  await expect(page.locator('[data-direction="recall"]')).toContainText(
    'Opens with your next Study plan.',
  );
  await page.getByRole('button', { name: 'Open Recall now', exact: true }).click();
  await expect(page.locator('[data-direction="recall"]')).toHaveAttribute(
    'data-direction-state',
    'open',
  );
  await expect(page.locator('[data-direction="recall"]')).toContainText('Open, not started yet');
  await expect(page.locator('[data-direction="production"]')).toContainText(
    'Opens when Recall holds for 21 days. Recall is not answered yet.',
  );
  await expect(page.getByText('That card direction is not available.')).toHaveCount(0);
  expect(attempts).toBe(1);
});

for (const screen of ['Study', 'Practice'] as const)
  for (const reduced of [false, true])
    test(`${screen} keeps Typing stable on focus and fits the measured keyboard area, reduced=${reduced}`, async ({
      page,
    }, info) => {
      await usePreferences(page, { locale: 'en', theme: 'dark' });
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await useFixtures(page, { decks: [deck], notes: [note] });
      if (screen === 'Study') {
        await page.route('**/api/study/session', (route) => route.fulfill({ json: plan(base) }));
        await page.goto('/');
        await page.getByRole('button', { name: 'Study', exact: true }).click();
      } else {
        let run: PracticeRun | null = null;
        let version = 0;
        await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
          if (route.request().method() === 'POST') {
            run = advancePractice(run, route.request().postDataJSON(), [note]);
            version++;
          }
          return route.fulfill({ json: { run, version } });
        });
        await page.goto(`/notes?deckId=${deck.id}`);
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
        await page.getByRole('combobox', { name: 'Response mode' }).selectOption('typing');
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      }
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-top', '47px');
        document.documentElement.style.setProperty('--safe-bottom', '34px');
      });
      const frame = page.locator('[data-shell-content]');
      const card = page.locator('.neu-learning-card');
      await expect(frame).toHaveCSS(
        'padding-top',
        page.viewportSize()!.width < 640 ? '59px' : '71px',
      );
      await page.evaluate(() => document.fonts.ready);
      await frame.evaluate(async (element) => {
        await Promise.all(
          element
            .getAnimations({ subtree: true })
            .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => undefined)),
        );
      });
      const normal = await card.boundingBox();
      const initialFrame = await frame.boundingBox();
      const header = await page.locator('.neu-session > header').boundingBox();
      const progress =
        screen === 'Practice' ? await page.locator('.neu-practice-progress').boundingBox() : null;
      await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
      const input = page.getByLabel('Type your answer', { exact: true });
      await expect(input).toBeFocused();
      expect(await page.locator('.neu-session > header').boundingBox()).toEqual(header);
      if (progress)
        expect(await page.locator('.neu-practice-progress').boundingBox()).toEqual(progress);
      const phone = page.viewportSize()!.width < 640;
      await expect.poll(() => card.boundingBox()).toEqual(normal);
      const full = await page.evaluate(() => window.innerHeight);
      const accessory = await page.evaluate(() =>
        Number.parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--keyboard-accessory'),
        ),
      );
      const reveal = page.getByRole('button', { name: 'Show answer', exact: true });
      const session = page.locator('.neu-session');
      for (const [height, top] of [
        [full - 119, 40],
        [full - 340, 120],
        [full - 270, 0],
        [full - 450, 180],
        [full - 340, 70],
      ]) {
        await page.evaluate(
          ([h, y]) => {
            Object.defineProperties(window.visualViewport!, {
              height: { configurable: true, get: () => h },
              offsetTop: { configurable: true, get: () => y },
            });
            window.visualViewport!.dispatchEvent(new Event('resize'));
            window.visualViewport!.dispatchEvent(new Event('scroll'));
          },
          [height, top],
        );
        if (phone && full - height > 120) {
          await expect(page.locator('html')).toHaveCSS('--visual-viewport-height', `${height}px`);
          await waitForFrame(frame);
          const surface = (await frame.boundingBox())!;
          expect(surface.y).toBe(top);
          expect(surface.height).toBeCloseTo(height - accessory, 0);
          await expect(frame).toHaveCSS('padding-top', '59px');
          const usableBottom = top + height - accessory;
          if (await session.evaluate((box) => box.scrollHeight > box.clientHeight + 1)) {
            // In a short band the input and action can share a scroll box,
            // but its hit area must still end above the keyboard.
            await expect
              .poll(
                async () => (await input.boundingBox())!.y + (await input.boundingBox())!.height,
              )
              .toBeLessThanOrEqual(usableBottom - 8);
            await reveal.scrollIntoViewIfNeeded();
          }
          await expect
            .poll(async () => {
              const action = (await reveal.boundingBox())!;
              return action.y + action.height;
            })
            .toBeLessThanOrEqual(usableBottom - 8);
        }
      }
      await session.evaluate(async (box) => {
        await Promise.all(box.getAnimations().map((animation) => animation.finished));
      });
      const field = await input.boundingBox();
      const action = await page
        .getByRole('button', { name: 'Show answer', exact: true })
        .boundingBox();
      if (phone) {
        const usableBottom = full - 340 + 70 - accessory;
        const area = (await session.boundingBox())!;
        expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(area.y - 1);
        expect(field!.y + field!.height).toBeLessThanOrEqual(usableBottom - 8);
        expect(usableBottom - (action!.y + action!.height)).toBeGreaterThanOrEqual(8);
        expect(usableBottom - (action!.y + action!.height)).toBeLessThan(90);
      } else expect(action!.y - (normal!.y + normal!.height)).toBeLessThan(24);
      const prompt = (await card.locator('.neu-learning-prompt').boundingBox())!;
      const reading = (await card.locator('.neu-learning-reading').boundingBox())!;
      expect(prompt.y).toBeGreaterThanOrEqual(reading.y);
      expect(prompt.y + prompt.height).toBeLessThanOrEqual(reading.y + reading.height + 1);
      if (phone) expect(prompt.y).toBeGreaterThan(70 + 47);
      expect(await input.evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px');
      await page.screenshot({
        path: info.outputPath(`typing-ready-${screen}-${reduced}.png`),
        scale: 'css',
      });
      await input.fill('Sorgfalt');
      await input.press('Enter');
      await expect(page.locator('.neu-spelling')).toBeVisible();
      await expect(input).toHaveCount(0);
      await page.evaluate((height) => {
        Object.defineProperties(window.visualViewport!, {
          height: { configurable: true, get: () => height },
          offsetTop: { configurable: true, get: () => 0 },
        });
        window.visualViewport!.dispatchEvent(new Event('resize'));
      }, full);
      await expect.poll(() => frame.boundingBox()).toEqual(initialFrame);
      if (screen === 'Study')
        await expect(page.getByRole('button', { name: /^Good / })).toBeEnabled();
      else await expect(page.getByRole('button', { name: 'Known', exact: true })).toBeEnabled();
    });

for (const screen of ['Study', 'Practice'] as const)
  for (const [height, visibleTop] of [
    [667, 390],
    [932, 590],
  ] as const)
    test(`${screen} fills the visible space at ${height}px with every control reachable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height });
      await usePreferences(page, { locale: 'en', theme: 'dark' });
      await useFixtures(page, { decks: [deck], notes: [note] });
      if (screen === 'Study') {
        await page.route('**/api/study/session', (route) => route.fulfill({ json: plan(base) }));
        await page.goto('/');
        await page.getByRole('button', { name: 'Study', exact: true }).click();
      } else {
        let run: PracticeRun | null = null;
        await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
          if (route.request().method() === 'POST')
            run = advancePractice(run, route.request().postDataJSON(), [note]);
          return route.fulfill({ json: { run, version: run ? 1 : 0 } });
        });
        await page.goto(`/notes?deckId=${deck.id}`);
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
        await page.getByRole('combobox', { name: 'Response mode' }).selectOption('typing');
        await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      }
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-top', '47px');
        document.documentElement.style.setProperty('--safe-bottom', '34px');
        document.documentElement.style.fontSize = '125%';
      });
      await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
      const input = page.getByLabel('Type your answer', { exact: true });
      await expect(input).toBeFocused();
      await page.evaluate((visible) => {
        Object.defineProperty(window.visualViewport!, 'height', {
          configurable: true,
          get: () => visible,
        });
        window.visualViewport!.dispatchEvent(new Event('resize'));
      }, visibleTop);
      await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'open');
      await waitForFrame(page.locator('[data-shell-content]'));
      const session = page.locator('.neu-session');
      const scrollable = await session.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
        return element.scrollHeight > element.clientHeight;
      });
      const card = await page.locator('.neu-learning-card').boundingBox();
      const field = await input.boundingBox();
      const accessory = await page.evaluate(() =>
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--keyboard-accessory'),
        ),
      );
      const bottom = visibleTop - accessory;
      expect(card!.height).toBeGreaterThanOrEqual(height === 667 ? 160 : 290);
      expect(field!.y + field!.height).toBeLessThan(bottom);
      const show = page.getByRole('button', { name: 'Show answer' });
      if (scrollable) {
        expect(height).toBe(667);
        await show.scrollIntoViewIfNeeded();
      }
      const action = (await show.boundingBox())!;
      expect(bottom - (action.y + action.height)).toBeGreaterThanOrEqual(0);
      expect(bottom - (action.y + action.height)).toBeLessThan(42);
    });

for (const screen of ['Study', 'Practice'] as const)
  test(`${screen} reopens Typing and advances through a second card`, async ({ page }) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    const second = { ...note, id: id(20), fields: { term: 'Baum', translation: 'tree' } };
    await useFixtures(page, { decks: [deck], notes: [note, second] });
    if (screen === 'Study') {
      await page.route('**/api/study/session', (route) =>
        route.fulfill({
          json: {
            ...plan(base),
            cards: [base, { ...base, id: id(21), noteId: second.id }],
            notes: [note, second],
            availableCount: 2,
            newCount: 2,
          },
        }),
      );
      await page.route('**/api/reviews', (route) =>
        route.fulfill({ json: { ...reviewAcknowledgement(route), card: base } }),
      );
      await page.goto('/');
      await page.getByRole('button', { name: 'Study', exact: true }).click();
    } else {
      let run: PracticeRun | null = null;
      let version = 0;
      await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
        if (route.request().method() === 'POST') {
          run = advancePractice(run, route.request().postDataJSON(), [note, second]);
          version++;
        }
        return route.fulfill({ json: { run, version } });
      });
      await page.goto(`/notes?deckId=${deck.id}`);
      await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      await page.getByRole('combobox', { name: 'Response mode' }).selectOption('typing');
      await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    }
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    const first = page.getByLabel('Type your answer', { exact: true });
    await expect(first).toBeFocused();
    await first.press('Enter');
    await expect(page.locator('.neu-spelling')).toHaveCount(0);
    await first.fill('Sorgfaltx');
    await first.blur();
    await expect(first).not.toBeFocused();
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    await expect(first).toBeFocused();
    await expect(first).toHaveValue('Sorgfaltx');
    await first.fill('Sorgfalt');
    await first.press('Enter');
    await expect(page.locator('.neu-spelling')).toBeVisible();
    if (screen === 'Study') await page.getByRole('button', { name: /^Good / }).click();
    else await page.getByRole('button', { name: 'Known', exact: true }).click();
    await expect(page.getByText('tree', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    await expect(page.getByLabel('Type your answer', { exact: true })).toBeFocused();
  });

for (const [scenario, submitted] of [
  ['exact spelling', 'Sorgfalt'],
  ['letter case', 'sorgfalt'],
  ['extra letter', 'Sorgfaltx'],
  ['missing letter', 'Sorgfat'],
  ['changed letter', 'Sorgfelt'],
  ['wrong word', 'Banane'],
  ['accepted alternative', 'Genauigkeit'],
] as const)
  test(`typed feedback remains local: ${scenario}`, async ({ page }, info) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await useFixtures(page, { decks: [deck], notes: [note] });
    await page.route('**/api/study/session', (route) =>
      route.fulfill({
        json: {
          ...plan(base),
          notes: [{ ...note, fields: { ...note.fields, acceptedAnswers: ['Genauigkeit'] } }],
        },
      }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: 'Study', exact: true }).click();
    await page.getByRole('textbox', { name: 'Type your answer', exact: true }).click();
    const input = page.getByLabel('Type your answer', { exact: true });
    await input.fill(submitted);
    await input.press('Enter');
    await expect(page.locator('.neu-spelling')).toContainText(
      submitted === 'Sorgfat' ? 'Sorgfalt' : submitted,
    );
    if (submitted === 'Banane') {
      await expect(page.getByRole('status')).toContainText('Incorrect');
      await expect(page.getByRole('status')).not.toContainText('Spelling differences');
    }
    await expect(page.locator('[data-g="tabbar"]')).not.toBeVisible();
    for (const name of ['Again', 'Hard', 'Good', 'Easy'])
      await expect(page.getByRole('button', { name: new RegExp(`^${name} `) })).toBeInViewport({
        ratio: 1,
      });
    await page.screenshot({ path: info.outputPath('feedback.png') });
  });

// Measure the first frame with the expected local state, independently of transport.
async function responsePaint(
  page: Page,
  button: Locator,
  expected: { text: string; visible: boolean },
) {
  await button.evaluate((element, expected) => {
    const measured = window as unknown as {
      nextPaint: Promise<{ milliseconds: number; text: string }>;
    };
    measured.nextPaint = new Promise((resolve) =>
      element.addEventListener(
        'click',
        () => {
          const started = performance.now();
          const sample = (now: number) => {
            const text = document.body.innerText;
            if (text.includes(expected.text) === expected.visible || now - started >= 200)
              resolve({ milliseconds: now - started, text });
            else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        },
        { once: true },
      ),
    );
  }, expected);
  await button.click();
  return page.evaluate(
    () =>
      (window as unknown as { nextPaint: Promise<{ milliseconds: number; text: string }> })
        .nextPaint,
  );
}
for (const success of [true, false])
  test(`participation projects through Today and Library before transport, success=${success}`, async ({
    page,
  }, info) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    const material = {
      ...note,
      studyCards: [{ direction: 'production', state: 'new', due: stamp, suspendedAt: null }],
    };
    let known = false;
    await useFixtures(page, { decks: [{ ...deck, noteCount: 1 }], notes: [material] });
    await page.route(`**/api/notes/${note.id}`, (route) =>
      route.fulfill({
        json: { note: { ...material, status: known ? 'known' : 'active' }, cards: [base] },
      }),
    );
    await page.route('**/api/decks', (route) =>
      route.fulfill({ json: { decks: [{ ...deck, noteCount: 1, fresh: known ? 0 : 1 }] } }),
    );
    await page.route('**/api/study/session', (route) =>
      route.fulfill({
        json: known
          ? {
              ...plan(base),
              cards: [],
              notes: [],
              availableCount: 0,
              newCount: 0,
              deckSummaries: [{ deckId: deck.id, due: 0, fresh: 0, nextDue: null }],
            }
          : plan(base),
      }),
    );
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/notes/status', async (route) => {
      await held;
      if (success) known = true;
      await route.fulfill(
        success
          ? { json: { changed: 1 } }
          : {
              status: 500,
              json: { error: { code: 'internal_error', correlationId: 'held-write' } },
            },
      );
    });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: /Words 0 to review/ }).click();
    await page.getByRole('button', { name: /Sorgfalt care/ }).click();
    const measured = await responsePaint(
      page,
      page.getByRole('button', { name: 'Mark as known', exact: true }),
      { text: 'Known', visible: true },
    );
    console.info('local-paint', info.title, measured.milliseconds);
    expect(measured.milliseconds).toBeLessThan(200);
    expect(measured.text).toContain('Known');
    expect(known).toBe(false);
    await page.getByRole('link', { name: 'Today', exact: true }).click();
    await expect(page.getByText('You are caught up', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Library', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Words 1 note', exact: true })).toBeVisible();
    release();
    await page.getByRole('link', { name: 'Today', exact: true }).click();
    if (success) await expect(page.getByText('You are caught up', { exact: true })).toBeVisible();
    else await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
    await info.attach('participation-paint', {
      body: JSON.stringify({ milliseconds: measured.milliseconds, success, requestHeld: true }),
      contentType: 'application/json',
    });
  });

test('moving a note projects its row and both Deck counts before transport', async ({
  page,
}, info) => {
  const target = { ...deck, id: id(8), name: 'Destination', fresh: 0, noteCount: 0 };
  const material = {
    ...note,
    studyCards: [{ direction: 'production', state: 'new', due: stamp, suspendedAt: null }],
  };
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [{ ...deck, noteCount: 1 }, target], notes: [material] });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let moveRequested = false;
  let moveSettled = false;
  await page.route('**/api/notes/move', async (route) => {
    moveRequested = true;
    await held;
    moveSettled = true;
    await route.fulfill({
      status: 500,
      json: { error: { code: 'internal_error', correlationId: 'held-move' } },
    });
  });
  await page.goto(`/notes?deckId=${deck.id}`);
  await page.getByRole('button', { name: 'Select notes', exact: true }).click();
  await page.getByRole('button', { name: /Sorgfalt care/ }).click();
  await page.getByRole('button', { name: 'Move to a deck', exact: true }).click();
  const measured = await responsePaint(
    page,
    page.getByRole('dialog').getByRole('button', { name: 'Move to a deck', exact: true }),
    { text: 'Sorgfalt', visible: false },
  );
  console.info('local-paint', info.title, measured.milliseconds);
  expect(measured.milliseconds).toBeLessThan(200);
  expect(measured.text).not.toContain('Sorgfalt');
  await expect.poll(() => moveRequested).toBe(true);
  const requestHeld = moveRequested && !moveSettled;
  expect(requestHeld).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Words 0 notes', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Destination 1 note', exact: true })).toBeVisible();
  release();
  await expect(page.getByRole('button', { name: 'Words 1 note', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Words 1 note/ }).click();
  await expect(page.getByRole('button', { name: /Sorgfalt care/ })).toBeVisible();
  await info.attach('move-paint', {
    body: JSON.stringify({ milliseconds: measured.milliseconds, requestHeld }),
    contentType: 'application/json',
  });
});

test('My Study Decks scope reacts locally while a replacement admission plan is held', async ({
  page,
}, info) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page, { decks: [deck], notes: [note] });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/study/session', async (route) => {
    if (Array.isArray(route.request().postDataJSON().deckIds)) await held;
    await route.fulfill({ json: plan(base) });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Study setup', exact: true }).click();
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await page.getByRole('checkbox', { name: /Words/ }).uncheck();
  const measured = await responsePaint(
    page,
    page.getByRole('button', { name: 'Apply', exact: true }),
    { text: 'No decks selected', visible: true },
  );
  console.info('local-paint', info.title, measured.milliseconds);
  expect(measured.milliseconds).toBeLessThan(200);
  expect(measured.text).toContain('No decks selected');
  await expect(page.getByRole('button', { name: /Words 0 to review/ })).toHaveCount(0);
  release();
});

for (const reduced of [false, true])
  test(`Practice completion progresses without blocking actions, reduced=${reduced}`, async ({
    page,
  }, info) => {
    await usePreferences(page, { locale: 'en', theme: 'dark' });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await useFixtures(page, { decks: [deck], notes: [note] });
    let run: PracticeRun | null = null,
      version = 0;
    await page.route(`**/api/decks/${deck.id}/practice`, (route) => {
      if (route.request().method() === 'POST') {
        run = advancePractice(run, route.request().postDataJSON(), [note]);
        version++;
      }
      return route.fulfill({ json: { run, version } });
    });
    await page.goto(`/notes?deckId=${deck.id}`);
    await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    await page.getByRole('button', { name: 'Show answer', exact: true }).click();
    await page.getByRole('button', { name: 'Known', exact: true }).click();
    const ring = page.getByRole('img', { name: 'Known: 100%', exact: true });
    await expect(ring).toBeVisible();
    const initial = await ring.innerText();
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeEnabled();
    if (reduced) expect(initial).toBe('100%');
    else {
      expect(parseInt(initial)).toBeLessThan(100);
      await page.screenshot({ path: info.outputPath('completion-drawing.png') });
    }
    await expect(ring).toHaveText('100%');
    await page.screenshot({ path: info.outputPath('completion-final.png') });
  });
