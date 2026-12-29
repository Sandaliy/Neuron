import { motionIsReduced } from '../preferences/motion';

import { cssDuration } from './css-duration';

const running = new WeakMap<Element, Animation[]>();

export function stopKeyboardMotion(frame: Element) {
  for (const animation of running.get(frame) ?? []) animation.cancel();
  running.delete(frame);
  frame.removeAttribute('data-moving-keys');
}

// A close can land halfway through a move. Fade in place even if the
// keyboard disappears and releases the space for password feedback.
export function setDialogExit(band: HTMLElement, closing: boolean) {
  if (!closing) {
    // Radix can reuse a band if it reopens before the fade finishes.
    stopKeyboardMotion(band);
    band.style.removeProperty('height');
    delete band.dataset['editingExit'];
    return;
  }
  for (const animation of running.get(band) ?? []) animation.pause();
  if (document.documentElement.dataset['keyboard'] === 'open') {
    band.style.height = getComputedStyle(band).height;
    band.dataset['editingExit'] = '';
  }
}

/**
 * Measure the displayed positions, including any interrupted move. Lay out the
 * new viewport once, then move the layers back from those positions. Safari's
 * pan is a coordinate change, so subtract it from both measurements.
 */
export function captureKeyboardMotion(top: number) {
  const band = document.querySelector<HTMLElement>('[data-dialog-band]');
  const frame = band ?? document.querySelector<HTMLElement>('[data-typing-session]');
  if (!frame || band?.dataset['state'] === 'closed') return;
  if (motionIsReduced()) {
    stopKeyboardMotion(frame);
    return;
  }

  const parts = band
    ? [band, ...band.querySelectorAll<HTMLElement>('.neu-dialog-surface, [data-dialog-footer]')]
    : Array.from(
        frame.querySelectorAll<HTMLElement>(
          '.neu-learning-surface, .neu-learning-reading, .neu-response, .neu-learning-actions',
        ),
      );
  const layers = parts.map((element) => {
    // Move the entire reading window with its prompt. Translating just the
    // text would take it through the edge of its own scroll box.
    const anchor =
      (element === band ? band.firstElementChild : element.querySelector('.neu-learning-prompt')) ??
      element;
    return { element, anchor, before: anchor.getBoundingClientRect() };
  });
  const interrupted = running.has(frame);
  stopKeyboardMotion(frame);

  return (nextTop: number) => {
    const styles = getComputedStyle(document.documentElement);
    const duration = interrupted
      ? cssDuration(styles.getPropertyValue('--dur-2'), 160)
      : cssDuration(styles.getPropertyValue('--dur-3'), 240);
    const timing = { duration, easing: interrupted ? 'ease-out' : 'ease-in-out' };
    const fits = frame.scrollHeight <= frame.clientHeight;
    const moves = layers.map(({ element, anchor, before }) => {
      const after = anchor.getBoundingClientRect();
      const dy = before.top - top - (after.top - nextTop);
      // Only empty surfaces change scale. Controls and type
      // stay at their native resolution.
      const scale =
        element.matches('.neu-learning-surface, .neu-dialog-surface') && after.height
          ? before.height / after.height
          : 1;
      return { element, dy, scale };
    });
    const animations: Animation[] = [];
    for (const { element, dy: distance, scale } of moves) {
      // The glass and footer already travel with the band.
      const dy = band && element !== band ? distance - moves[0]!.dy : distance;
      if (Math.abs(dy) < 1 && scale === 1) continue;
      animations.push(
        element.animate(
          [{ transform: `translate3d(0, ${dy}px, 0) scaleY(${scale})` }, { transform: 'none' }],
          timing,
        ),
      );
    }
    if (!animations.length) return;
    if (fits) frame.dataset['movingKeys'] = '';
    running.set(frame, animations);
    const start = document.timeline.currentTime;
    if (start !== null) for (const animation of animations) animation.startTime = start;
    animations[0]!.onfinish = () => {
      if (running.get(frame) === animations) stopKeyboardMotion(frame);
    };
  };
}
