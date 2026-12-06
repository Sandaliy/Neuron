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
  let reveal = 0;
  let staleBlur: ReturnType<typeof setTimeout> | undefined;
  let staleHeight = -1;
  let focusChanged = false;
  let open = false;
  let height = -1;
  let top = -1;
  let inset = -1;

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
    if (nextOpen !== open || root.dataset['keyboard'] === undefined)
      root.dataset['keyboard'] = nextOpen ? 'open' : 'closed';
    if (measuredHeight !== height) root.style.setProperty(VIEWPORT_HEIGHT, `${measuredHeight}px`);
    if (nextTop !== top) root.style.setProperty(VIEWPORT_TOP, `${nextTop}px`);
    if (nextInset !== inset) root.style.setProperty(KEYBOARD_INSET, `${nextInset}px`);
    open = nextOpen;
    height = measuredHeight;
    top = nextTop;
    inset = nextInset;

    // Give native focus scrolling the first frame. If another size arrived
    // in the meantime, the next measurement will check the new scroll bounds.
    if (focusChanged || resized) {
      window.cancelAnimationFrame(reveal);
      if (open && editing) {
        reveal = window.requestAnimationFrame(() => {
          if (focused === document.activeElement && Math.round(visual.height) === measuredHeight)
            revealFocused(focused);
        });
      }
    }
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
    window.cancelAnimationFrame(reveal);
    clearTimeout(staleBlur);
    root.style.removeProperty(KEYBOARD_INSET);
    root.style.removeProperty(VIEWPORT_HEIGHT);
    root.style.removeProperty(VIEWPORT_TOP);
    delete root.dataset['keyboard'];
    delete root.dataset['keyboardPlatform'];
  };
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
