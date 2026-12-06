import { motionIsReduced } from '../preferences/motion';

import { cssDuration } from './css-duration';

/** The measured visual viewport is shared by the app's keyboard-aware surfaces. */
const KEYBOARD_INSET = '--keyboard-inset';
const VIEWPORT_HEIGHT = '--visual-viewport-height';
const VIEWPORT_TOP = '--visual-viewport-top';

const KEYBOARD_OPEN_LOSS = 120;
const KEYBOARD_CLOSE_LOSS = 72;
const STALE_BLUR_MS = 650;
const SCROLLER = '[data-viewport-scroll], [data-dialog-body], [data-typing-session]';

export function trackViewport(): () => void {
  const viewport = window.visualViewport;
  const root = document.documentElement;
  if (!viewport || root.dataset['keyboard'] !== undefined) return () => undefined;
  const visual = viewport;

  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) root.dataset['keyboardPlatform'] = 'ios';
  let pending = 0;
  let lateSample: ReturnType<typeof setTimeout> | undefined;
  let staleBlur: ReturnType<typeof setTimeout> | undefined;
  let staleHeight = -1;
  let focusChanged = false;
  let open = false;
  let height = -1;
  let top = -1;
  let inset = -1;
  let placement: Animation | undefined;

  function measure() {
    pending = 0;
    const focused = document.activeElement;
    const editing = isEditor(focused);
    const normalScale = Math.abs((visual.scale ?? 1) - 1) < 0.01;
    const layoutHeight = window.innerHeight;
    const measuredHeight = normalScale ? Math.round(visual.height) : layoutHeight;
    const loss = layoutHeight - measuredHeight;
    if (measuredHeight !== staleHeight) staleHeight = -1;
    // Focus can begin a keyboard session. Once measured, only returning room
    // normally ends it. A focus handoff can come well before native dismissal.
    const nextOpen =
      normalScale &&
      measuredHeight !== staleHeight &&
      (open || editing) &&
      loss > (open ? KEYBOARD_CLOSE_LOSS : KEYBOARD_OPEN_LOSS);
    const nextTop = nextOpen ? Math.max(0, Math.round(visual.offsetTop)) : 0;
    const nextInset = nextOpen ? Math.max(0, loss - nextTop) : 0;
    const resized = nextOpen !== open || measuredHeight !== height;
    const center =
      nextOpen && !open && editing && !motionIsReduced()
        ? focused.closest<HTMLElement>('[data-viewport-center]')
        : null;
    const previousTop = center?.getBoundingClientRect().top;
    if (resized || nextTop !== top) {
      placement?.cancel();
      placement = undefined;
    }

    if (nextOpen !== open || root.dataset['keyboard'] === undefined)
      root.dataset['keyboard'] = nextOpen ? 'open' : 'closed';
    if (measuredHeight !== height) root.style.setProperty(VIEWPORT_HEIGHT, `${measuredHeight}px`);
    if (nextTop !== top) root.style.setProperty(VIEWPORT_TOP, `${nextTop}px`);
    if (nextInset !== inset) root.style.setProperty(KEYBOARD_INSET, `${nextInset}px`);
    open = nextOpen;
    height = measuredHeight;
    top = nextTop;
    inset = nextInset;

    // A visual pan alone is native scrolling. Reveal on a focus handoff or
    // resize, after all the layout variables have been written for this frame.
    if (open && editing && (focusChanged || resized)) revealFocused(focused);
    if (center && previousTop !== undefined) placement = easeIntoBand(center, previousTop);
    if (!open || editing || focusChanged || resized) {
      clearTimeout(staleBlur);
      if (open && !editing) {
        // WebKit can leave the last keyboard measurement behind when focus
        // has gone. Keep it through native movement, then discard a stale one.
        staleBlur = setTimeout(() => {
          if (isEditor(document.activeElement)) return;
          staleHeight = height;
          schedule();
        }, STALE_BLUR_MS);
      }
    }
    focusChanged = false;
  }

  function schedule() {
    if (!pending) pending = window.requestAnimationFrame(measure);
  }

  function onFocus() {
    focusChanged = true;
    schedule();
    if (!ios) return;
    // Some Safari states expose their final measurement late. Re-read it once
    // after focus changes in case the viewport event arrived before the value.
    clearTimeout(lateSample);
    lateSample = setTimeout(schedule, 360);
  }

  measure();
  const listeners = new AbortController();
  const options = { signal: listeners.signal, passive: true };
  visual.addEventListener('resize', schedule, options);
  visual.addEventListener('scroll', schedule, options);
  window.addEventListener('resize', schedule, options);
  window.addEventListener('pageshow', schedule, options);
  document.addEventListener('visibilitychange', schedule, options);
  document.addEventListener('focusin', onFocus, options);
  document.addEventListener('focusout', onFocus, options);

  return () => {
    listeners.abort();
    window.cancelAnimationFrame(pending);
    clearTimeout(lateSample);
    clearTimeout(staleBlur);
    placement?.cancel();
    root.style.removeProperty(KEYBOARD_INSET);
    root.style.removeProperty(VIEWPORT_HEIGHT);
    root.style.removeProperty(VIEWPORT_TOP);
    delete root.dataset['keyboard'];
    delete root.dataset['keyboardPlatform'];
  };
}

/** Soften a late opening sample when the centered form has room to travel. */
function easeIntoBand(element: HTMLElement, previousTop: number): Animation | undefined {
  const band = element.closest('[data-viewport-scroll]');
  if (!band) return;
  const bounds = element.getBoundingClientRect();
  const style = getComputedStyle(band);
  const bottom = band.getBoundingClientRect().bottom - (parseFloat(style.paddingBottom) || 0);
  const distance = Math.min(previousTop - bounds.top, bottom - bounds.bottom);
  if (distance < 2) return;
  return element.animate([{ translate: `0 ${distance}px` }, { translate: '0 0' }], {
    duration: cssDuration(style.getPropertyValue('--dur-2'), 160),
    easing: style.getPropertyValue('--ease-enter').trim() || 'ease-out',
  });
}

function isEditor(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || element.getAttribute('inputmode') === 'none')
    return false;
  if (element instanceof HTMLInputElement)
    return (
      !element.readOnly &&
      !element.disabled &&
      ['text', 'search', 'email', 'tel', 'url', 'password', 'number'].includes(element.type)
    );
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  return element.isContentEditable;
}

/** Reveal only inside the editing surface. Native scrolling owns document forms. */
function revealFocused(editor: HTMLElement) {
  const group = editor.closest('[data-field]') ?? editor;
  let box = editor.closest<HTMLElement>(SCROLLER);
  while (box && box.scrollHeight <= box.clientHeight) {
    box = box.parentElement?.closest<HTMLElement>(SCROLLER) ?? null;
  }
  if (!box) return;

  const view = box.getBoundingClientRect();
  const style = getComputedStyle(box);
  const start = view.top + (parseFloat(style.scrollPaddingTop) || 0);
  const end = view.bottom - (parseFloat(style.scrollPaddingBottom) || 0);
  let item = group.getBoundingClientRect();
  if (item.height > end - start) item = editor.getBoundingClientRect();
  if (item.top < start) box.scrollTop += item.top - start;
  else if (item.bottom > end) box.scrollTop += item.bottom - end;
}
