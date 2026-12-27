/** The measured visual viewport is shared by the app's keyboard-aware surfaces. */
const KEYBOARD_INSET = '--keyboard-inset';
const VIEWPORT_HEIGHT = '--visual-viewport-height';
const VIEWPORT_TOP = '--visual-viewport-top';

const KEYBOARD_OPEN_LOSS = 120;
const KEYBOARD_CLOSE_LOSS = 72;
const STALE_BLUR_MS = 650;
// A field handoff can briefly report the full page between two keyboard sizes.
const HANDOFF_MS = 90;
const SETTLE_MS = 420;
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
  let settleUntil = 0;
  let expansion: { height: number; since: number } | undefined;
  let documentReveal: ReturnType<typeof setTimeout> | undefined;
  let staleBlur: ReturnType<typeof setTimeout> | undefined;
  let staleHeight = -1;
  let focusChanged = false;
  let open = false;
  let height = -1;
  let top = -1;
  let inset = -1;

  function measure() {
    pending = 0;
    const now = performance.now();
    // On Home Screen WebKit the last offset can arrive without another event.
    if (now < settleUntil) schedule();
    const focused = document.activeElement;
    const editing = isEditor(focused);
    const normalScale = Math.abs((visual.scale ?? 1) - 1) < 0.01;
    const layoutHeight = ios ? Math.max(root.clientHeight, window.innerHeight) : window.innerHeight;
    const measuredHeight = normalScale ? Math.round(visual.height) : layoutHeight;
    if (measuredHeight <= 0) return;
    const loss = layoutHeight - measuredHeight;
    if (ios && normalScale && open && measuredHeight > height) {
      if (expansion?.height !== measuredHeight) expansion = { height: measuredHeight, since: now };
      if (now - expansion.since < HANDOFF_MS) {
        schedule();
        return;
      }
    }
    expansion = undefined;
    if (measuredHeight !== staleHeight) staleHeight = -1;
    // Focus can begin a keyboard session. Once measured, only returning room
    // normally ends it. A focus handoff can come well before native dismissal.
    const nextOpen =
      normalScale &&
      measuredHeight !== staleHeight &&
      (open || editing) &&
      loss > (open ? KEYBOARD_CLOSE_LOSS : KEYBOARD_OPEN_LOSS);
    const nextTop = nextOpen ? Math.min(loss, Math.max(0, Math.round(visual.offsetTop))) : 0;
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

    // Let the browser pan first. Recheck a clipped field when its frame
    // finishes resizing, never on a scroll alone.
    if (focusChanged || resized) {
      window.cancelAnimationFrame(reveal);
      clearTimeout(documentReveal);
      if (open && editing) {
        const check = () => {
          if (focused === document.activeElement && Math.round(visual.height) === measuredHeight)
            revealFocused(focused, top, height);
        };
        if (focused.closest(SCROLLER)) reveal = window.requestAnimationFrame(check);
        else documentReveal = setTimeout(check, HANDOFF_MS);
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

  function settle() {
    if (ios && (open || isEditor(document.activeElement)))
      settleUntil = performance.now() + SETTLE_MS;
    schedule();
  }

  function onFocus() {
    focusChanged = true;
    settle();
  }

  function onFrameEnd(event: TransitionEvent) {
    const editor = document.activeElement;
    if (
      open &&
      isEditor(editor) &&
      event.propertyName === 'height' &&
      event.target instanceof HTMLElement &&
      event.target.matches('[data-dialog-band], [data-shell-content]') &&
      event.target.contains(editor)
    )
      revealFocused(editor, top, height);
  }

  measure();
  const listeners = new AbortController();
  const options = { signal: listeners.signal, passive: true };
  visual.addEventListener(
    'resize',
    () => {
      // A real resize after refocus can report the same keyboard as the last visit.
      if (isEditor(document.activeElement)) staleHeight = -1;
      settle();
    },
    options,
  );
  visual.addEventListener('scroll', schedule, options);
  window.addEventListener('resize', settle, options);
  window.addEventListener('pageshow', settle, options);
  document.addEventListener('visibilitychange', settle, options);
  document.addEventListener('focusin', onFocus, options);
  document.addEventListener('focusout', onFocus, options);
  if (ios) {
    document.addEventListener('pointerup', focusInPlace, options);
    document.addEventListener('transitionend', onFrameEnd, options);
  }

  return () => {
    listeners.abort();
    window.cancelAnimationFrame(pending);
    window.cancelAnimationFrame(reveal);
    clearTimeout(documentReveal);
    clearTimeout(staleBlur);
    root.style.removeProperty(KEYBOARD_INSET);
    root.style.removeProperty(VIEWPORT_HEIGHT);
    root.style.removeProperty(VIEWPORT_TOP);
    delete root.dataset['keyboard'];
    delete root.dataset['keyboardPlatform'];
  };
}

/** Give Safari the real field during the tap, before its default focus scroll
 * targets the old layout. Preserve the native click, selection and long press. */
function focusInPlace(event: PointerEvent) {
  const field = event.target;
  if (
    event.pointerType !== 'touch' ||
    !event.isPrimary ||
    event.defaultPrevented ||
    !(field instanceof HTMLElement) ||
    !isEditor(field) ||
    field === document.activeElement ||
    !field.closest(SCROLLER)
  )
    return;
  field.focus({ preventScroll: true });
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

function revealFocused(editor: HTMLElement, top: number, height: number) {
  const group = editor.closest('[data-field]') ?? editor;
  let box = editor.closest<HTMLElement>(SCROLLER);
  while (box && box.scrollHeight <= box.clientHeight) {
    box = box.parentElement?.closest<HTMLElement>(SCROLLER) ?? null;
  }
  if (!box) {
    if (editor.closest(SCROLLER) || !editor.closest('.neu-auth, [data-shell-content]')) return;
    const style = getComputedStyle(document.documentElement);
    const start = top + (parseFloat(style.getPropertyValue('--safe-top')) || 0) + 8;
    const end =
      top + height - (parseFloat(style.getPropertyValue('--keyboard-toolbar-inset')) || 0) - 8;
    const field = editor.getBoundingClientRect();
    // Leave tall text areas and already visible controls to native caret scrolling.
    if (field.height > end - start || (field.top >= start && field.bottom <= end)) return;
    const delta = field.top < start ? field.top - start : field.bottom - end;
    window.scrollBy(0, delta < 0 ? Math.floor(delta) : Math.ceil(delta));
    return;
  }

  const view = box.getBoundingClientRect();
  const style = getComputedStyle(box);
  const start = view.top + (parseFloat(style.scrollPaddingTop) || 0);
  const end = view.bottom - (parseFloat(style.scrollPaddingBottom) || 0);
  if (box.hasAttribute('data-typing-session')) {
    // On a very short phone let the header scroll away before the prompt.
    const reading = box.querySelector('.neu-learning-reading')?.getBoundingClientRect();
    const action = box.querySelector('.neu-learning-actions')?.getBoundingClientRect();
    if (reading && action && action.bottom - reading.top <= view.height) {
      box.scrollTop += action.bottom - view.bottom;
      return;
    }
  }
  let item = group.getBoundingClientRect();
  if (item.height > end - start) item = editor.getBoundingClientRect();
  if (item.top < start) box.scrollTop += item.top - start;
  else if (item.bottom > end) box.scrollTop += item.bottom - end;
}
