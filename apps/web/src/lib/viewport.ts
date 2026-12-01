/** Viewport geometry for dialogs and toasts.
 * Native fixed navigation handles browser chrome. Measurements are batched
 * and never scroll document forms. */
const KEYBOARD_INSET = '--keyboard-inset';
const VIEWPORT_HEIGHT = '--visual-viewport-height';

/**
 * Where the visible part of the page starts, measured from the layout viewport.
 *
 * Zero almost always, and not zero on iOS with a keyboard up: the visual
 * viewport scrolls there independently of the layout one, and anything
 * positioned against the layout viewport is then off the top of the screen by
 * this much.
 */
const VIEWPORT_TOP = '--visual-viewport-top';

/** Compatibility variable; native fixed chrome must not receive a second lift. */
const CHROME_INSET = '--chrome-inset';

/** Below this, a shrunken viewport is a browser bar rather than a keyboard. */
const KEYBOARD_THRESHOLD_PX = 120;
const KEYBOARD_CLOSE_THRESHOLD_PX = 72;
// Safari may finish moving the keyboard after the field has already blurred.
const BLUR_SETTLE_MS = 500;
const EDITOR_SCROLL_BOX = '[data-dialog-body], [data-learning-screen][data-typing-session]';

/**
 * Movement smaller than this is not a state change.
 *
 * iOS reports the visual viewport a fraction of a pixel at a time while a
 * finger is on the glass, and again while a scroll rubber bands at either end.
 * Following every one of those moved the tab bar by a pixel per frame, which is
 * the jitter this exists to stop. Zero is always taken, because the toolbar
 * having gone entirely is a state change however small its last step was.
 */
const NOISE_PX = 3;

let keyboardWasOpen = false;
let blurUntil = 0;
let blurTimer: ReturnType<typeof setTimeout> | undefined;
let revealTimer: ReturnType<typeof setTimeout> | undefined;
const keyboardListeners = new Set<(open: boolean) => void>();

export function keyboardIsOpen(): boolean {
  return keyboardWasOpen;
}

export function onKeyboardChange(listener: (open: boolean) => void): () => void {
  keyboardListeners.add(listener);
  return () => keyboardListeners.delete(listener);
}

/*
 * What the document is currently carrying. A custom property written on the
 * root element invalidates style for the whole tree, so the ones that have not
 * changed are not written at all.
 */
let published = { keyboard: -1, chrome: -1, height: -1, top: -1 };

let pending = 0;

/** The new value, unless it is close enough to the old one to be noise. */
function settle(next: number, current: number): number {
  if (next === 0 || current < 0) {
    return next;
  }

  return Math.abs(next - current) < NOISE_PX ? current : next;
}

function measure(): void {
  pending = 0;

  const visual = window.visualViewport;

  if (!visual) {
    return;
  }

  const heightLoss = Math.max(0, Math.round(window.innerHeight - visual.height));
  const visualTop = Math.max(0, Math.round(visual.offsetTop));
  const covered = Math.max(0, heightLoss - visualTop);
  const focused = document.activeElement;
  const editing = isEditor(focused);
  const closing = keyboardWasOpen && performance.now() < blurUntil;
  const normalScale = Math.abs((visual.scale ?? 1) - 1) < 0.01;
  // Panning changes offsetTop, not keyboard size. Pinch zoom is not a keyboard.
  const keyboardOpen =
    normalScale &&
    (editing || closing) &&
    heightLoss > (keyboardWasOpen ? KEYBOARD_CLOSE_THRESHOLD_PX : KEYBOARD_THRESHOLD_PX);
  const root = document.documentElement;

  /*
   * The keyboard inset is zero unless it really is a keyboard. A sheet that
   * lifted itself by the height of Safari's toolbar would sit halfway up the
   * screen for no reason.
   */
  const keyboard = settle(keyboardOpen ? covered : 0, published.keyboard);
  const chrome = 0; // Native fixed navigation already follows Safari's chrome.
  const height = settle(
    Math.round(normalScale ? visual.height : window.innerHeight),
    published.height,
  );
  // A panned visual viewport only matters to an open keyboard dialog. Leaving
  // this at zero while Safari's chrome moves avoids a document-wide style write
  // on every ordinary scroll event.
  const top = settle(keyboardOpen ? visualTop : 0, published.top);

  if (keyboard !== published.keyboard) {
    published.keyboard = keyboard;
    root.style.setProperty(KEYBOARD_INSET, `${keyboard}px`);
  }

  if (chrome !== published.chrome) {
    published.chrome = chrome;
    root.style.setProperty(CHROME_INSET, `${chrome}px`);
  }

  const heightChanged = height !== published.height;
  if (heightChanged) {
    published.height = height;
    root.style.setProperty(VIEWPORT_HEIGHT, `${height}px`);
  }

  if (top !== published.top) {
    published.top = top;
    root.style.setProperty(VIEWPORT_TOP, `${top}px`);
  }

  if (keyboardOpen !== keyboardWasOpen || root.dataset['keyboard'] === undefined) {
    keyboardWasOpen = keyboardOpen;

    /*
     * The tab bar goes away while the keyboard is up. It belongs to the bottom
     * of the screen and the keyboard has taken that, and a bar riding on top of
     * the keys is what a web page does rather than what an app does.
     */
    root.dataset['keyboard'] = keyboardOpen ? 'open' : 'closed';

    if (keyboardOpen) revealFocused();
    for (const listener of keyboardListeners) listener(keyboardOpen);
  }
  if (keyboardOpen && editing && heightChanged && focused.closest(EDITOR_SCROLL_BOX)) {
    // Let the scroll box settle before reading layout again. Opening the
    // keyboard often delivers another geometry sample after the first reveal.
    clearTimeout(revealTimer);
    revealTimer = setTimeout(revealFocused, 90);
  }
}

function isEditor(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  if (element instanceof HTMLInputElement)
    return (
      !element.readOnly &&
      !element.disabled &&
      ['text', 'search', 'email', 'tel', 'url', 'password', 'number'].includes(element.type)
    );
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  return element.isContentEditable;
}

/**
 * Measures once, on the next frame.
 *
 * Every event that can move the viewport lands here rather than in `measure`.
 * iOS fires resize and scroll on the visual viewport more than once a frame
 * while its toolbar slides in and out, and each one of those used to write
 * three custom properties on the root element, which recalculates style for
 * every element in the document.
 */
function schedule(): void {
  if (typeof window.requestAnimationFrame !== 'function') {
    measure();

    return;
  }

  if (pending === 0) {
    pending = window.requestAnimationFrame(measure);
  }
}

function onViewportEvent(): void {
  schedule();
}

/** Reveal the editor in its own scroll box. The browser owns document focus scrolling. */
function revealFocused(): void {
  const focused = document.activeElement;

  if (!(focused instanceof HTMLElement)) {
    return;
  }

  if (!focused.matches('input, textarea, select, [contenteditable]')) {
    return;
  }

  const group = focused.closest('[data-field]') ?? focused;
  const box = group.closest(EDITOR_SCROLL_BOX);

  if (box instanceof HTMLElement) {
    scrollWithin(box, group);

    return;
  }

  // Native focus scrolling owns document forms. Only a dialog's inner scroller
  // needs help; scrolling the document again fights Safari's keyboard panning.
}

/**
 * Scrolls one box, and nothing above it.
 *
 * `scrollIntoView` walks every scrollable ancestor, the document included. A
 * sheet is `position: fixed`, and on iOS a fixed element does not reliably stay
 * put while the page underneath it is being scrolled with the keyboard up: the
 * sheet drifts, and the button at the bottom of it ends up behind the keys.
 * The sheet's body is the only thing that has any business moving here, so this
 * moves that and leaves the page alone.
 *
 * @param box the scrolling part of the sheet
 * @param target the field group that has to be on screen
 */
function scrollWithin(box: HTMLElement, target: Element): void {
  const view = box.getBoundingClientRect();
  const item = target.getBoundingClientRect();

  const above = item.top - view.top;
  const below = item.bottom - view.bottom;

  // Already inside, or too tall to fit either way: align its top and let the
  // rest of it be scrolled to by hand.
  if (item.height > view.height || above < 0) {
    box.scrollTop += above;

    return;
  }

  if (below > 0) {
    box.scrollTop += below;
  }
}

let watching = false;

function onFocusIn(): void {
  if (isEditor(document.activeElement)) {
    blurUntil = 0;
    clearTimeout(blurTimer);
  }
  schedule();
  if (keyboardWasOpen) {
    revealFocused();
  }
}

function onFocusOut(event: FocusEvent): void {
  if (keyboardWasOpen && isEditor(event.target instanceof Element ? event.target : null)) {
    blurUntil = performance.now() + BLUR_SETTLE_MS;
    clearTimeout(blurTimer);
    blurTimer = setTimeout(schedule, BLUR_SETTLE_MS);
  }
  schedule();
}

/**
 * Starts watching.
 *
 * A second call does nothing, and a browser with no visual viewport to ask is
 * left with the CSS defaults in `global.css`, which are the no keyboard answer.
 *
 * @returns a function that stops watching and puts the defaults back
 */
export function trackViewport(): () => void {
  const visual = window.visualViewport;

  if (!visual || watching) {
    return () => undefined;
  }

  watching = true;

  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) document.documentElement.dataset['keyboardPlatform'] = 'ios';
  measure();

  visual.addEventListener('resize', onViewportEvent);
  // The visual viewport scrolls independently of the page on iOS when the
  // keyboard is up, which moves the bottom edge without resizing anything.
  visual.addEventListener('scroll', onViewportEvent);

  // Moving between two fields with the keyboard already open resizes nothing,
  // so the reveal has to hang off focus as well.
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  window.addEventListener('resize', onViewportEvent);
  window.addEventListener('pageshow', onViewportEvent);
  document.addEventListener('visibilitychange', onViewportEvent);

  return () => {
    if (pending !== 0) {
      window.cancelAnimationFrame(pending);
      pending = 0;
    }

    visual.removeEventListener('resize', onViewportEvent);
    visual.removeEventListener('scroll', onViewportEvent);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('resize', onViewportEvent);
    window.removeEventListener('pageshow', onViewportEvent);
    document.removeEventListener('visibilitychange', onViewportEvent);

    document.documentElement.style.removeProperty(KEYBOARD_INSET);
    document.documentElement.style.removeProperty(CHROME_INSET);
    document.documentElement.style.removeProperty(VIEWPORT_HEIGHT);
    document.documentElement.style.removeProperty(VIEWPORT_TOP);
    delete document.documentElement.dataset['keyboard'];
    delete document.documentElement.dataset['keyboardPlatform'];
    clearTimeout(blurTimer);
    clearTimeout(revealTimer);
    blurUntil = 0;

    published = { keyboard: -1, chrome: -1, height: -1, top: -1 };
    keyboardWasOpen = false;
    watching = false;
  };
}
