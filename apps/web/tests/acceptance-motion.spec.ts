import { expect, test } from '@playwright/test';

import { useFixtures, usePreferences } from './fixtures';

test('Study disclosure moves surrounding layout continuously and reverses mid-flight', async ({
  page,
}, info) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeEnabled();
  const button = page.getByRole('button', { name: 'Study setup', exact: true });
  await expect(button).toBeVisible();
  const frames = await button.evaluate(async (button) => {
    const content = document.getElementById(button.getAttribute('aria-controls')!)!;
    const heights: number[] = [];
    const times: number[] = [];
    const collect = (duration: number) =>
      new Promise<void>((resolve) => {
        const start = performance.now();
        const sample = (time: number) => {
          const height = content.getBoundingClientRect().height;
          // Chromium can deliver a duplicate initial frame. Omit only an
          // identical sample; movement at zero elapsed time must still fail.
          if (times.at(-1) !== time || heights.at(-1) !== height) {
            heights.push(height);
            times.push(time);
          }
          if (performance.now() - start < duration) requestAnimationFrame(sample);
          else resolve();
        };
        requestAnimationFrame(sample);
      });
    (button as HTMLButtonElement).click();
    await collect(300);
    (button as HTMLButtonElement).click();
    await collect(70);
    const beforeReverse = content.getBoundingClientRect().height;
    (button as HTMLButtonElement).click();
    await collect(300);
    const token = getComputedStyle(document.documentElement).getPropertyValue('--dur-3').trim();
    return {
      heights,
      beforeReverse,
      times,
      duration: Number.parseFloat(token) * (token.endsWith('ms') ? 1 : 1000),
    };
  });
  await info.attach('disclosure-frames', {
    body: JSON.stringify(frames),
    contentType: 'application/json',
  });
  expect(
    frames.heights.filter((height) => height > 1 && height < Math.max(...frames.heights) - 1)
      .length,
  ).toBeGreaterThan(3);
  const maximum = Math.max(...frames.heights);
  expect(frames.beforeReverse).toBeGreaterThan(0);
  expect(frames.beforeReverse).toBeLessThan(maximum - 1);
  // Use frame timestamps: delayed callbacks can execute less than 1ms apart.
  // WebKit can sample at 20–30Hz; do not assume each frame lasts 16ms. The
  // easing peaks around 3x average speed, with subpixel layout quantization.
  const changes = frames.heights
    .slice(1)
    .map((height, index) => Math.abs(height - frames.heights[index]!));
  const speeds = changes.map(
    (change, index) => change / (frames.times[index + 1]! - frames.times[index]!),
  );
  expect(Math.max(...changes)).toBeLessThan(maximum * 0.75);
  expect(Math.max(...speeds)).toBeLessThan((maximum * 4) / frames.duration);
  expect(frames.heights.at(-1)).toBeCloseTo(maximum, 0);
});

test('Grammar reveals complete text, preserves mounted controls and aligns German toggles', async ({
  page,
}, info) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.route('**/api/decks', (route) =>
    route.fulfill({
      json: {
        decks: [
          {
            id: 'd5',
            kind: 'deck',
            name: 'Grammar deck',
            parentId: null,
            path: [],
            children: [],
            settings: { targetLanguage: 'de' },
            due: 0,
            fresh: 0,
          },
        ],
      },
    }),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/notes/new?deckId=d5');
  await page.getByLabel('Part of speech', { exact: true }).selectOption('verb');
  const grammar = page.getByRole('button', { name: 'Grammar', exact: true });
  const frames = await grammar.evaluate(async (button) => {
    const content = document.getElementById(button.getAttribute('aria-controls')!)!;
    const fade = content.querySelector('.neu-disclosure-content')!;
    const frames: Array<{
      height: number;
      opacity: number;
      complete: boolean;
      clippedUnits: number;
    }> = [];
    (button as HTMLButtonElement).click();
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const sample = () => {
        const height = content.getBoundingClientRect().height;
        const boundary = content.getBoundingClientRect().bottom;
        const clippedUnits = Array.from(
          fade.querySelectorAll('label, input, textarea, select, button, p'),
        ).filter((unit) => {
          // A closed section nested inside keeps layout boxes it does not paint.
          if (unit.closest('[data-disclosure-open="false"]')) return false;
          const bounds = unit.getBoundingClientRect();
          return bounds.height > 0 && bounds.top < boundary - 1 && bounds.bottom > boundary + 1;
        }).length;
        frames.push({
          clippedUnits,
          height,
          opacity: Number(getComputedStyle(fade).opacity),
          complete: height >= fade.getBoundingClientRect().height - 1,
        });
        if (performance.now() - start < 500) requestAnimationFrame(sample);
        else resolve();
      };
      requestAnimationFrame(sample);
    });
    return frames;
  });
  await info.attach('grammar-reveal-frames', {
    body: JSON.stringify(frames),
    contentType: 'application/json',
  });
  // The body grows over several frames rather than appearing.
  expect(frames.filter((frame) => frame.height > 1 && !frame.complete).length).toBeGreaterThan(3);
  // Its content fades in while it grows, and a line cut by the edge is never at full strength.
  expect(frames.some((frame) => frame.opacity > 0.05 && frame.opacity < 0.95)).toBe(true);
  expect(frames.every((frame) => frame.clippedUnits === 0 || frame.opacity < 0.99)).toBe(true);
  expect(frames.at(-1)).toMatchObject({ complete: true, opacity: 1 });
  const past = page.getByLabel('Präteritum', { exact: true });
  await past.fill('ging');
  await past.evaluate((element) => {
    (element as HTMLInputElement).dataset['retained'] = 'true';
  });
  await grammar.click();
  await expect(grammar).toHaveAttribute('aria-expanded', 'false');
  await expect(past).toHaveCount(1);
  await grammar.click();
  await expect(past).toHaveValue('ging');
  expect(await past.getAttribute('data-retained')).toBe('true');
  for (const [choice, toggle] of [
    ['Auxiliary', 'Separable'],
    ['Takes the case', 'Reflexive'],
  ]) {
    const control = await page.getByLabel(choice!, { exact: true }).boundingBox();
    const boolean = await page.getByRole('switch', { name: toggle!, exact: true }).boundingBox();
    expect(
      Math.abs(control!.y + control!.height / 2 - boolean!.y - boolean!.height / 2),
    ).toBeLessThan(1);
  }
  await page.setViewportSize({ width: 280, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(280);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await grammar.click();
  await grammar.click();
  await expect(past).toBeVisible();
  await expect(past).toHaveValue('ging');
});

test('security panel entrance has intermediate frames and keeps focus and actions reachable', async ({
  page,
}, info) => {
  await usePreferences(page, { locale: 'en', theme: 'dark' });
  await useFixtures(page);
  await page.goto('/settings');
  const frames = await page
    .getByRole('button', { name: 'Change your password', exact: true })
    .evaluate(async (button) => {
      (button as HTMLButtonElement).click();
      const frames: Array<{ opacity: number; top: number; elapsed: number }> = [];
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const sample = () => {
          const panel = document.querySelector('[role="dialog"]');
          if (panel)
            frames.push({
              opacity: Number(getComputedStyle(panel).opacity),
              top: panel.getBoundingClientRect().top,
              elapsed: performance.now() - start,
            });
          if (performance.now() - start < 450) requestAnimationFrame(sample);
          else resolve();
        };
        requestAnimationFrame(sample);
      });
      return frames;
    });
  await info.attach('security-panel-frames', {
    body: JSON.stringify(frames),
    contentType: 'application/json',
  });
  // Windows WebKit can deliver coarse frames. Check visible entrance milestones
  // rather than assuming a rendering frequency; Chromium FPS budgets are separate.
  expect(frames[0]!.opacity).toBeLessThanOrEqual(0.01);
  expect(frames.some((frame) => frame.opacity > 0.01 && frame.opacity < 0.99)).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await expect(page.getByRole('dialog')).toBeFocused();
  await page.getByLabel('Current password', { exact: true }).focus();
  const { clearance, bottoms, layouts } = await page
    .locator('[data-dialog-band]')
    .evaluate(async (band) => {
      const viewport = window.visualViewport!;
      const surface = band.querySelector('.neu-dialog-surface')!;
      const bottoms = [surface.getBoundingClientRect().bottom];
      const heights = new Set<number>();
      Object.defineProperties(viewport, {
        height: { configurable: true, get: () => 476 },
        offsetTop: { configurable: true, get: () => 40 },
      });
      viewport.dispatchEvent(new Event('resize'));
      do {
        await new Promise(requestAnimationFrame);
        heights.add(band.clientHeight);
        bottoms.push(surface.getBoundingClientRect().bottom - viewport.offsetTop);
      } while (band.getAnimations().some((motion) => motion.playState === 'running'));
      return {
        clearance: parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--keyboard-accessory'),
        ),
        bottoms,
        layouts: heights.size,
      };
    });
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', 'open');
  if (clearance) {
    expect(layouts).toBe(1);
    expect(new Set(bottoms).size).toBeGreaterThan(2);
    for (let index = 1; index < bottoms.length; index++)
      expect(bottoms[index]).toBeLessThanOrEqual(bottoms[index - 1]! + 1);
  }
  const panel = await page.getByRole('dialog').boundingBox();
  const action = await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Save', exact: true })
    .boundingBox();
  expect(panel!.y).toBeGreaterThanOrEqual(40);
  expect(action!.y + action!.height).toBeLessThanOrEqual(516 - clearance);
  await page.getByLabel('New password', { exact: true }).focus();
  await expect(page.getByLabel('New password', { exact: true })).toBeFocused();
  const exit = await page.getByRole('dialog').evaluate(async (panel) => {
    const scrim = panel.parentElement!.previousElementSibling!;
    const initial = panel.getBoundingClientRect();
    const origin = initial.top - window.visualViewport!.offsetTop;
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    Object.defineProperties(window.visualViewport!, {
      height: { configurable: true, value: window.innerHeight },
      offsetTop: { configurable: true, value: 0 },
    });
    window.visualViewport!.dispatchEvent(new Event('resize'));
    const samples: { opacity: number; backdrop: number; widthChange: number; shift: number }[] = [];
    await new Promise<void>((resolve) => {
      function sample() {
        if (!panel.isConnected) return resolve();
        const rect = panel.getBoundingClientRect();
        samples.push({
          opacity: Number(getComputedStyle(panel).opacity),
          backdrop: scrim.isConnected ? Number(getComputedStyle(scrim).opacity) : 0,
          widthChange: Math.abs(rect.width - initial.width),
          shift: Math.abs(rect.top - window.visualViewport!.offsetTop - origin),
        });
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    return samples;
  });
  expect(exit.some(({ opacity }) => opacity > 0.01 && opacity < 0.99)).toBe(true);
  expect(exit.some(({ backdrop }) => backdrop > 0.01 && backdrop < 0.99)).toBe(true);
  for (const frame of exit) {
    expect(frame.widthChange).toBeLessThan(1);
    if (frame.opacity > 0.1) {
      expect(frame.backdrop).toBeGreaterThan(0);
      expect(frame.shift).toBeLessThan(1);
    }
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
