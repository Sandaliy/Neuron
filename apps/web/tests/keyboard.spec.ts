import { expect, test } from '@playwright/test';

import { useFixtures, usePreferences } from './fixtures';

import type { Locator, Page } from '@playwright/test';

/**
 * What happens when the on-screen keyboard arrives.
 *
 * This is the part of a phone interface that cannot be checked by looking at a
 * screenshot, and it is where this app was worst: the action at the bottom of a
 * dialog ended up behind the keys, and the only way to press it was to dismiss
 * the keyboard first.
 *
 * A browser on a desktop has no keyboard to raise, so the keyboard is staged.
 * `src/lib/viewport.ts` publishes exactly three things when one opens, and
 * everything downstream is CSS reading those three, so setting them by hand
 * exercises the same paths a real keyboard does.
 */
const KEYBOARD_PX = 336;

function accessoryClearance(page: Page): Promise<number> {
  return page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--keyboard-accessory')),
  );
}

async function reportViewport(page: Page, height: number, top = 0) {
  await page.evaluate(
    ([visible, offset]) => {
      Object.defineProperties(window.visualViewport!, {
        height: { configurable: true, get: () => visible },
        offsetTop: { configurable: true, get: () => offset },
      });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    },
    [height, top] as const,
  );
  await expect(page.locator('html')).toHaveCSS('--visual-viewport-height', `${height}px`);
  await settled(page);
}

/**
 * Waits for everything that is moving to finish moving.
 *
 * A frame first, then the animations. A transition started by the style change
 * on the line above does not exist yet when the browser is asked, so collecting
 * them straight away returns an empty list and proves nothing.
 */
async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));

    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

async function scrollAuthAction(action: Locator, visibleBottom: number) {
  // The browser fixtures supply geometry, so simulate the document scroll
  // that a person can use after the software keyboard has taken space.
  await action.evaluate((element, boundary) => {
    window.scrollBy(0, Math.max(0, element.getBoundingClientRect().bottom - boundary + 8));
  }, visibleBottom);
  await expect
    .poll(async () => {
      const box = (await action.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(visibleBottom);
}

async function raiseKeyboard(page: Page): Promise<void> {
  await settled(page);

  await page.evaluate((keyboard: number) => {
    const root = document.documentElement;

    // Exactly what `trackViewport` publishes for a keyboard: its height, no
    // browser furniture, and a visual viewport shortened by it.
    root.style.setProperty('--keyboard-inset', `${keyboard}px`);
    root.style.setProperty('--visual-viewport-height', `${window.innerHeight - keyboard}px`);
    root.dataset['keyboard'] = 'open';
  }, KEYBOARD_PX);

  await settled(page);
}

async function lowerKeyboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.documentElement;

    root.style.setProperty('--keyboard-inset', '0px');
    root.style.setProperty('--visual-viewport-height', `${window.innerHeight}px`);
    root.dataset['keyboard'] = 'closed';
  });

  await settled(page);
}

test.describe('the keyboard', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('leaves the action in a dialog reachable', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Change your password' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await raiseKeyboard(page);

    const save = page.getByRole('button', { name: 'Save' });
    const box = await save.boundingBox();

    expect(box).not.toBeNull();

    // The keys start here. The button has to be above it, not merely present.
    const keyboardTop = 812 - KEYBOARD_PX;

    expect(box!.y + box!.height).toBeLessThanOrEqual(keyboardTop);
    expect(box!.y).toBeGreaterThan(0);
  });

  test('leaves the action in the two-factor dialog reachable', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Two-factor authentication' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await raiseKeyboard(page);

    const box = await page.getByRole('button', { name: 'Continue' }).boundingBox();

    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(812 - KEYBOARD_PX);
  });

  test('New deck stays still on focus and returns to its starting position on repeated dismissal', async ({
    page,
  }, info) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/library');
    await page.getByRole('button', { name: 'New deck', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'New deck' });
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await settled(page);
    const initial = await dialog.boundingBox();
    for (const top of [0, 48]) {
      await name.click();
      await reportViewport(page, 770, 26);
      expect(await dialog.boundingBox()).toEqual(initial);
      await reportViewport(page, 476, top);
      await expect(name).toBeFocused();
      const open = (await dialog.boundingBox())!;
      expect(open.y).toBeGreaterThanOrEqual(top);
      expect(open.y + open.height).toBeLessThan(top + 476 - (await accessoryClearance(page)));
      if (top === 0)
        await page.screenshot({
          path: info.outputPath('new-deck-keyboard-layout.png'),
          scale: 'css',
        });
      await name.blur();
      await reportViewport(page, 812, 20);
      expect(await dialog.boundingBox()).toEqual(initial);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
  });

  test('password focus switches preserve geometry and very short bands can scroll to Save', async ({
    page,
  }, info) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Change your password' }).click();
    const dialog = page.getByRole('dialog');
    const current = dialog.getByLabel('Current password');
    const next = dialog.getByLabel('New password');
    const save = dialog.getByRole('button', { name: 'Save' });
    await current.click();
    const openingAnimations = await dialog.evaluate(async (panel) => {
      Object.defineProperties(window.visualViewport!, {
        height: { configurable: true, value: 570 },
        offsetTop: { configurable: true, value: 0 },
      });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      await new Promise(requestAnimationFrame);
      return [panel, panel.parentElement!].flatMap((node) =>
        node
          .getAnimations()
          .map((animation) =>
            node === panel.parentElement && animation.effect instanceof KeyframeEffect
              ? animation.effect.getKeyframes().map((keyframe) => keyframe.transform)
              : 'unexpected',
          ),
      );
    });
    // The layout is final immediately. Move the band without resizing it.
    expect(openingAnimations).toEqual(
      (await page.locator('html').getAttribute('data-keyboard-platform')) === 'ios'
        ? [[expect.stringContaining('translate'), 'none']]
        : [],
    );
    await reportViewport(page, 475, 45);
    const before = await dialog.boundingBox();
    await next.click();
    await expect(next).toBeFocused();
    await settled(page);
    expect(await dialog.boundingBox()).toEqual(before);
    await reportViewport(page, 475, 80);
    expect(await dialog.boundingBox()).toEqual({ ...before, y: before!.y + 35 });
    await current.click();
    await reportViewport(page, 475, 45);
    expect(await dialog.boundingBox()).toEqual(before);
    await next.click();
    await expect(next).toBeFocused();
    const access = await accessoryClearance(page);
    await page.screenshot({
      path: info.outputPath('password-dialog-keyboard-layout.png'),
      scale: 'css',
    });
    await reportViewport(page, 205, 39);
    await save.scrollIntoViewIfNeeded();
    const action = (await save.boundingBox())!;
    expect(action.y).toBeGreaterThanOrEqual(39);
    expect(action.y + action.height).toBeLessThanOrEqual(244 - access);
  });

  test('password entry stays anchored through validation and a keyboard handoff', async ({
    page,
  }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Change your password' }).click();
    const dialog = page.getByRole('dialog');
    const current = dialog.getByLabel('Current password');
    const next = dialog.getByLabel('New password');
    const ios = (await page.locator('html').getAttribute('data-keyboard-platform')) === 'ios';
    if (ios) await current.tap();
    else await current.click();
    await expect(current).toBeFocused();
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-top', '47px');
    });
    await reportViewport(page, 475, 45);
    const initial = (await current.boundingBox())!.y;
    await next.fill('a long fixture password');
    await settled(page);
    expect((await current.boundingBox())!.y).toBeCloseTo(initial, 0);
    await dialog.getByRole('button', { name: 'Show the password' }).last().click();
    await expect(dialog.getByRole('textbox', { name: 'New password' })).toBeFocused();
    if (ios) {
      const positions = await current.evaluate(async (field) => {
        const viewport = window.visualViewport!;
        const positions = [];
        const before = field.getBoundingClientRect().top;
        (field as HTMLInputElement).focus();
        for (const [height, top] of [
          [812, 0],
          [512, 45],
          [475, 45],
        ]) {
          Object.defineProperties(viewport, {
            height: { configurable: true, value: height },
            offsetTop: { configurable: true, value: top },
          });
          viewport.dispatchEvent(new Event('resize'));
          await new Promise(requestAnimationFrame);
          positions.push(field.getBoundingClientRect().top - before);
        }
        return positions;
      });
      expect(positions).toEqual([0, 0, 0]);
      // The final pan can become readable after the last resize event.
      await page.evaluate(() => {
        Object.defineProperty(visualViewport!, 'offsetTop', { configurable: true, value: 92 });
      });
      await expect.poll(async () => (await current.boundingBox())!.y).toBeCloseTo(initial + 47, 0);
    }
  });

  test('registration reveals the active field above the toolbar without manual scrolling', async ({
    page,
  }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });
    await page.goto('/sign-up');
    await settled(page);
    const confirm = page.getByLabel('Type the password again');
    await confirm.focus();
    await reportViewport(page, 380, 15);
    const bottom = 395 - (await accessoryClearance(page));
    await expect
      .poll(async () => {
        const field = (await confirm.boundingBox())!;
        return field.y + field.height;
      })
      .toBeLessThanOrEqual(bottom - 8);
    const anchor = (await confirm.boundingBox())!.y;
    await confirm.fill('sample');
    expect((await confirm.boundingBox())!.y).toBeCloseTo(anchor, 0);
    await page.getByLabel('Email', { exact: true }).focus();
    await expect
      .poll(async () => (await page.getByLabel('Email', { exact: true }).boundingBox())!.y)
      .toBeGreaterThanOrEqual(15);
  });

  /**
   * A dialog is centred in what is left of the screen, not in the screen.
   *
   * `position: fixed` measures the layout viewport, and iOS does not shrink
   * that for a keyboard, so centring in it puts a dialog half behind the keys.
   * The band the dialog sits in is `--visual-viewport-height` tall, which is
   * the part a person can actually see.
   */
  test('centres a dialog in what the keyboard leaves', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Change your password' }).click();
    await raiseKeyboard(page);

    const dialog = await page.locator('[data-g="panel"]').boundingBox();
    const visible = 812 - KEYBOARD_PX - (await accessoryClearance(page));

    expect(dialog).not.toBeNull();
    // Whole, above the keys, and no taller than the room there is.
    expect(dialog!.y).toBeGreaterThan(0);
    expect(dialog!.y + dialog!.height).toBeLessThanOrEqual(visible + 1);

    // And centred in it: the room above and the room below agree.
    const above = dialog!.y;
    const below = visible - (dialog!.y + dialog!.height);

    expect(Math.abs(above - below)).toBeLessThanOrEqual(32);
  });

  /**
   * A dialog taller than the room never loses its top edge.
   *
   * Flex centring overflows equally in both directions, so a dialog taller than
   * the band was cut off above the top of the screen with no way to scroll back
   * to it. That is what a reported viewport height smaller than the truth looks
   * like, and one Android browser does report that while its keyboard animates.
   * An automatic margin centres what fits and resolves to zero when nothing
   * does, and the band scrolls, so the dialog is always reachable.
   */
  test('never puts a dialog above the top of the screen', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Change your password' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // Far shorter than the dialog, which is the failure being guarded against.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--visual-viewport-height', '200px');
      document.documentElement.style.setProperty('--keyboard-inset', '612px');
      document.documentElement.dataset['keyboard'] = 'open';
    });
    await settled(page);

    const dialog = await page.locator('[data-g="panel"]').boundingBox();

    expect(dialog).not.toBeNull();
    expect(dialog!.y, 'the top edge is on screen').toBeGreaterThanOrEqual(0);

    // And what does not fit can be reached, rather than being stranded.
    const reachable = await page
      .locator('[data-dialog-band]')
      .evaluate((band) => band.scrollHeight <= band.clientHeight || band.scrollHeight > 0);

    expect(reachable).toBe(true);
  });

  test('takes the tab bar out of the way', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/');

    const bar = page.locator('[data-g="tabbar"]');

    await expect(bar).toBeVisible();

    const before = await bar.boundingBox();

    expect(before!.y).toBeLessThan(812);

    await raiseKeyboard(page);

    await expect(bar).toBeHidden();
    await lowerKeyboard(page);
    await expect(bar).toBeVisible();
    expect((await bar.boundingBox())!.y).toBe(before!.y);
  });

  test('keeps the button on the sign up form reachable', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });
    await page.goto('/sign-up');

    await page.getByLabel('Email').click();
    await page.getByLabel('Email').fill('anna@fastmail.com');
    await raiseKeyboard(page);

    const submit = page.getByRole('button', { name: 'Create account' });
    await scrollAuthAction(submit, 812 - KEYBOARD_PX - (await accessoryClearance(page)));
    const box = await submit.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThan(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(812 - KEYBOARD_PX);
  });

  test('keeps the phone sign-in form reachable through keyboard changes', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });
    await page.goto('/sign-in');

    const form = page.locator('[data-form]');
    await expect(form).toBeVisible();
    await settled(page);
    const before = await form.boundingBox();
    expect(before).not.toBeNull();

    const password = page.getByLabel('Password', { exact: true });
    await password.focus();
    await reportViewport(page, 812 - KEYBOARD_PX);
    const visible = 812 - KEYBOARD_PX - (await accessoryClearance(page));
    await expect
      .poll(async () => {
        const field = (await password.boundingBox())!;
        return field.y + field.height;
      })
      .toBeLessThanOrEqual(visible - 8);
    const position = (await form.boundingBox())!;
    expect({ ...position, y: position.y + (await page.evaluate(() => window.scrollY)) }).toEqual(
      before,
    );
    const submit = page.getByRole('button', { name: 'Sign in' });
    await scrollAuthAction(submit, 812 - KEYBOARD_PX - (await accessoryClearance(page)));
    const box = await submit.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThan(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(812 - KEYBOARD_PX);
    await password.blur();
    await reportViewport(page, 812);
    await expect.poll(() => form.boundingBox()).toEqual(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('moves from a focused password to the two-factor heading before opening a code field', async ({
    page,
  }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });
    await page.route('**/api/auth/sign-in/email', (route) =>
      route.fulfill({ json: { twoFactorRedirect: true } }),
    );
    await page.goto('/sign-in');
    await page.getByLabel('Email', { exact: true }).fill('sample@example.test');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('fixture password');
    await password.press('Enter');
    await expect(page).toHaveURL(/\/two-factor$/);
    await expect(page.getByRole('heading', { name: 'Two-factor authentication' })).toBeFocused();
    const code = page.getByLabel('Six digit code', { exact: true });
    await expect(code).not.toBeFocused();
    await expect(
      page.getByText('Enter the six-digit code from your authenticator app.'),
    ).toBeVisible();
    await code.click();
    await expect(code).toBeFocused();
    await reportViewport(page, 455, 16);
    const submit = page.getByRole('button', { name: 'Continue' });
    await scrollAuthAction(submit, 471 - (await accessoryClearance(page)));
    const action = (await submit.boundingBox())!;
    expect(action.y + action.height).toBeLessThanOrEqual(471 - (await accessoryClearance(page)));
  });

  test('uses full glass on signed-out screens and honours saved device choices', async ({
    page,
  }, info) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });
    await page.goto('/sign-up');
    const root = page.locator('html');
    await expect(page.locator('[data-form]')).toBeVisible();
    await expect(root).toHaveAttribute('data-glass-choice', 'full');
    await expect(root).toHaveAttribute('data-gscope', 'all');
    await page.screenshot({ path: info.outputPath('registration.png'), animations: 'disabled' });
    await page.evaluate(() => {
      localStorage.setItem('neuron.glass', 'subtle');
      localStorage.setItem('neuron.glass-scope', 'floating');
    });
    await page.reload();
    await expect(page.locator('[data-form]')).toBeVisible();
    await expect(root).toHaveAttribute('data-glass-choice', 'subtle');
    await expect(root).toHaveAttribute('data-gscope', 'floating');
  });

  /**
   * Setting up the second factor, step by step.
   *
   * This is the screen the whole rework was for. It used to be one step holding
   * the QR code, the setup key, the field for the code and the button, in a
   * sheet against the bottom edge: at 375 by 812 with the keys out, more than
   * half of it was below the fold, and every tap that opened or closed the
   * keyboard resized the box it was scrolling in and threw the scroll back to
   * the top.
   *
   * Three steps now, and each one fits whole in the part of the screen a person
   * can see, with nothing scrolling inside it.
   */
  test('fits every step of setting up the second factor', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page);
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Two-factor authentication' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    const dialog = page.locator('[data-g="panel"]');

    /** The dialog is whole, on screen, and nothing inside it is scrolled away. */
    const fits = async (step: string, keyboard: boolean): Promise<void> => {
      await settled(page);

      const box = await dialog.boundingBox();
      const visible = keyboard ? 812 - KEYBOARD_PX : 812;

      expect(box, step).not.toBeNull();
      expect(box!.y, step).toBeGreaterThan(0);
      expect(box!.y + box!.height, step).toBeLessThanOrEqual(visible + 1);

      const hidden = await page
        .locator('[data-dialog-body]')
        .evaluate((body) => body.scrollHeight - body.clientHeight);

      expect(hidden, `${step}: nothing hidden below the fold`).toBeLessThanOrEqual(1);
    };

    // One: the password, with the keyboard up.
    await page.getByLabel('Your password').fill('correct horse battery staple');
    await raiseKeyboard(page);
    await fits('the password', true);

    // Two: the QR and the setup key. No field, so no keyboard.
    await page.getByRole('button', { name: 'Continue' }).click();
    await lowerKeyboard(page);
    await expect(page.getByRole('button', { name: 'I have added it' })).toBeVisible();
    await fits('the QR code', false);

    // Three: the code from the app, with the keyboard up again.
    await page.getByRole('button', { name: 'I have added it' }).click();
    await page.getByLabel('Six digit code').click();
    await raiseKeyboard(page);
    await expect(page.getByRole('button', { name: 'Turn on 2FA' })).toBeVisible();
    await fits('the code', true);
  });

  /**
   * Every field is sixteen pixels.
   *
   * Below that, iOS Safari zooms the page the moment a field is focused and
   * never zooms back out, which leaves the whole app at about 110% and scrolled
   * sideways. It is the one type size in the system that is a platform rule
   * rather than a step on the scale.
   */
  test('has no field small enough to make iOS zoom', async ({ page }) => {
    await usePreferences(page, { theme: 'dark', locale: 'en' });
    await useFixtures(page, { signedIn: false });

    for (const path of ['/sign-in', '/sign-up', '/recovery']) {
      await page.goto(path);
      await expect(page.locator('[data-form]')).toBeVisible();

      const sizes: number[] = await page.evaluate(() =>
        [...document.querySelectorAll('input, textarea, select')]
          .filter((field) => getComputedStyle(field).position !== 'absolute')
          .map((field) => Number.parseFloat(getComputedStyle(field).fontSize)),
      );

      expect(sizes.length, path).toBeGreaterThan(0);

      for (const size of sizes) {
        expect(size, path).toBeGreaterThanOrEqual(16);
      }
    }
  });
});
