import { Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { cssDuration } from '../lib/css-duration';
import { BACKGROUND_EVENT } from '../lib/interactions';
import { motionIsReduced } from '../preferences/motion';

import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

const REVEAL = 64;
const SLOP = 8;

interface Gesture {
  readonly events: AbortController;
  readonly x: number;
  readonly y: number;
  readonly origin: number;
  readonly width: number;
  readonly threshold: number;
  offset: number;
  dragging: boolean;
}

function offsetOf(surface: HTMLDivElement): number {
  if (!surface.style.transform) return 0;
  const transform = getComputedStyle(surface).transform;
  return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
}

/** Live row tracking and one in-list exit for either Delete control or a full swipe. */
export function SwipeDelete({
  children,
  label,
  disabled,
  open,
  showDirect,
  onOpen,
  onDelete,
  onUnavailable,
}: {
  readonly children: ReactNode;
  readonly label: string;
  readonly disabled: boolean;
  readonly open: boolean;
  readonly showDirect: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly onDelete: (exited: Promise<void>) => Promise<boolean>;
  readonly onUnavailable: () => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const suppress = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  const departure = useRef<Animation | null>(null);
  const committing = useRef(false);
  const [leaving, setLeaving] = useState(false);

  function paint(x: number, dragging = false, armed = false) {
    const row = root.current;
    if (!row || !surface.current || !icon.current) return;
    const distance = -x;
    const iconX = (REVEAL - distance) * (distance <= REVEAL ? 0.5 : 0.28);
    surface.current.style.transform = `translateX(${x}px)`;
    icon.current.style.transform = `translateX(${iconX}px)`;
    icon.current.style.opacity = String(Math.max(0, Math.min(1, (distance - 14) / 34)));
    if (row.dataset['swipeActive'] !== String(x < 0)) row.dataset['swipeActive'] = String(x < 0);
    if (row.dataset['swipeDragging'] !== String(dragging))
      row.dataset['swipeDragging'] = String(dragging);
    if (row.dataset['swipeArmed'] !== String(armed)) row.dataset['swipeArmed'] = String(armed);
  }

  useLayoutEffect(() => {
    if (disabled) {
      gesture.current?.events.abort();
      gesture.current = null;
    }
    if (!gesture.current && !committing.current) paint(!disabled && open ? -REVEAL : 0);
  }, [open, disabled]);

  useLayoutEffect(
    () => () => {
      gesture.current?.events.abort();
      departure.current?.cancel();
    },
    [],
  );

  async function remove(offset?: number) {
    const row = root.current;
    const foreground = surface.current;
    if (!row || !foreground || disabled || committing.current) return;
    committing.current = true;
    setLeaving(true);
    const x = offset ?? offsetOf(foreground);
    let exited = Promise.resolve();
    if (!motionIsReduced()) {
      const style = getComputedStyle(row);
      // The row keeps its slot until this fade completes. A body-level copy can
      // outlive the row and its clip while the virtual list compacts underneath.
      const exit = row.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: cssDuration(style.getPropertyValue('--dur-2'), 160),
        easing: style.getPropertyValue('--ease-exit').trim() || 'ease-out',
        fill: 'forwards',
      });
      departure.current = exit;
      const background = () => exit.finish();
      window.addEventListener(BACKGROUND_EVENT, background, { once: true });
      exited = exit.finished.then(
        () => window.removeEventListener(BACKGROUND_EVENT, background),
        () => window.removeEventListener(BACKGROUND_EVENT, background),
      );
      if (x < 0) paint(Math.max(-row.clientWidth, x - 36));
    }
    if (await onDelete(exited)) return;
    departure.current?.cancel();
    departure.current = null;
    committing.current = false;
    setLeaving(false);
    paint(0);
  }

  function handleDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (
      disabled ||
      committing.current ||
      event.button !== 0 ||
      (event.isTrusted && !event.isPrimary)
    )
      return;
    gesture.current?.events.abort();
    gesture.current = null;
    suppress.current = false;
    const foreground = surface.current;
    if (!foreground) return;
    const deleteTarget = (event.target as Element).closest<HTMLButtonElement>(
      'button[data-direct-delete], button[data-swipe-action]',
    );
    const row = event.currentTarget;
    const pointerId = event.pointerId;
    const origin = offsetOf(foreground);
    const width = row.clientWidth;
    const events = new AbortController();
    const g: Gesture = {
      events,
      x: event.clientX,
      y: event.clientY,
      origin,
      offset: origin,
      width,
      threshold: Math.min(200, Math.max(128, width * 0.5)),
      dragging: false,
    };
    gesture.current = g;
    if (origin < 0) paint(origin, true);
    if (!open) onOpen(false);

    const stop = () => {
      events.abort();
      gesture.current = null;
    };
    const cancel = () => {
      stop();
      paint(open ? -REVEAL : 0);
    };
    const cancelPointer = (next: PointerEvent) => {
      if (next.pointerId === pointerId) cancel();
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const dx = next.clientX - g.x;
      const dy = next.clientY - g.y;
      if (!g.dragging) {
        if (Math.abs(dy) > SLOP && Math.abs(dy) > Math.abs(dx)) return cancel();
        if (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        g.dragging = true;
        suppress.current = true;
        if (next.isTrusted && next.pointerType === 'mouse') row.setPointerCapture(pointerId);
      }
      g.offset = Math.max(-g.width, Math.min(0, g.origin + dx));
      paint(g.offset, true, -g.offset >= g.threshold);
    };
    const up = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      stop();
      if (!g.dragging) {
        paint(open ? -REVEAL : 0);
        // A browser may omit the synthesized click after a preceding swipe.
        // A touch released within the same Delete target still counts as a tap.
        if (
          next.isTrusted &&
          next.pointerType === 'touch' &&
          deleteTarget &&
          !deleteTarget.disabled &&
          Math.hypot(next.clientX - g.x, next.clientY - g.y) < SLOP &&
          deleteTarget.contains(document.elementFromPoint(next.clientX, next.clientY))
        ) {
          suppress.current = true;
          void remove(g.origin);
        }
        return;
      }
      if (-g.offset >= g.threshold) {
        void remove(g.offset);
        return;
      }
      const reveal = g.offset < -REVEAL / 2;
      paint(reveal ? -REVEAL : 0);
      onOpen(reveal);
    };
    // Keep the touch browser's original capture. The handlers still receive
    // events when the moving surface leaves the original hit target.
    const options = { capture: true, passive: true, signal: events.signal };
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', up, options);
    window.addEventListener('pointercancel', cancelPointer, options);
    window.addEventListener('lostpointercapture', cancelPointer, options);
    window.addEventListener('blur', cancel, options);
    window.addEventListener(BACKGROUND_EVENT, cancel, options);
  }

  return (
    <div
      ref={root}
      className="neu-swipe relative select-none overflow-hidden"
      inert={leaving}
      style={{ touchAction: 'pan-y' }}
      onPointerDown={handleDown}
      onClickCapture={(event) => {
        const pointerClick =
          event.detail !== 0 ||
          ('pointerType' in event.nativeEvent && event.nativeEvent.pointerType !== '');
        if (!committing.current && (!suppress.current || !pointerClick)) return;
        suppress.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        data-swipe-action=""
        aria-label={label}
        aria-hidden={!open || disabled}
        tabIndex={open && !disabled ? 0 : -1}
        disabled={!open || disabled || leaving}
        className="absolute inset-0 flex items-center justify-end text-on-accent disabled:pointer-events-none"
        onClick={() => void remove()}
      >
        <span
          ref={icon}
          className="neu-swipe-icon flex shrink-0 justify-center"
          style={{ width: REVEAL }}
        >
          <Trash2 size={20} aria-hidden="true" />
        </span>
      </button>
      <div ref={surface} className="neu-swipe-surface relative flex bg-base hover:bg-raised">
        {children}
        {showDirect && (
          <button
            type="button"
            aria-label={label}
            data-direct-delete=""
            data-tone="text"
            aria-disabled={disabled || undefined}
            title={label}
            className="flex size-44 shrink-0 items-center justify-center self-center rounded-12 text-tertiary hover:text-error active:bg-fill-error-quiet"
            onClick={() => (disabled ? onUnavailable() : void remove())}
          >
            <Trash2 size={16} aria-hidden="true" className="pointer-events-none" />
          </button>
        )}
      </div>
    </div>
  );
}
