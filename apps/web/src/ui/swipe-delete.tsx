import { Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { cssDuration } from '../lib/css-duration';
import { motionIsReduced } from '../preferences/motion';

import type { PointerEvent, ReactNode } from 'react';

const REVEAL = 64;
const SLOP = 8;

function commitDistance(width: number): number {
  return Math.min(200, Math.max(128, width * 0.5));
}

function iconTransform(distance: number): string {
  // Keep the icon centered in a narrow reveal, then let it trail the row.
  const x = distance <= REVEAL ? (REVEAL - distance) / 2 : (REVEAL - distance) * 0.28;
  return `translateX(${x}px)`;
}

function animateDeparture(row: HTMLDivElement, offset: number): void {
  if (motionIsReduced()) return;
  // The optimistic write can unmount the virtual row immediately. Carry its
  // clip and action with it so the next row can take its place underneath.
  const bounds = row.getBoundingClientRect();
  const style = getComputedStyle(row);
  const duration = cssDuration(style.getPropertyValue('--dur-2'), 160);
  const easing = style.getPropertyValue('--ease-enter').trim() || 'ease-out';
  const ghost = row.cloneNode(true) as HTMLDivElement;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  delete ghost.dataset['swipeDragging'];
  ghost.dataset['swipeDeparture'] = '';
  Object.assign(ghost.style, {
    position: 'absolute',
    left: `${bounds.left + window.scrollX}px`,
    top: `${bounds.top + window.scrollY}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
    clipPath: style.clipPath,
    pointerEvents: 'none',
    zIndex: '5',
  });
  document.body.append(ghost);
  ghost.lastElementChild?.animate(
    [{ transform: `translateX(${offset}px)` }, { transform: `translateX(${-bounds.width}px)` }],
    { duration, easing, fill: 'both' },
  );
  ghost
    .querySelector('.neu-swipe-icon')
    ?.animate([{ transform: iconTransform(-offset) }, { transform: iconTransform(bounds.width) }], {
      duration,
      easing,
      fill: 'both',
    });
  const animation = ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 0.24 }, { opacity: 0 }], {
    duration,
    fill: 'both',
  });
  animation.onfinish = animation.oncancel = () => ghost.remove();
}

/** A horizontal gesture owns the pointer only after direction is established. */
export function SwipeDelete({
  children,
  label,
  disabled,
  open,
  onOpen,
  onDelete,
}: {
  readonly children: ReactNode;
  readonly label: string;
  readonly disabled: boolean;
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly onDelete: () => void | Promise<void>;
}) {
  const gesture = useRef<{
    pointerId: number;
    x: number;
    y: number;
    origin: number;
    offset: number;
    wasOpen: boolean;
    horizontal: boolean;
    width: number;
  } | null>(null);
  const suppress = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  const [committing, setCommitting] = useState(false);

  function paint(x: number, dragging = false, armed = false) {
    const row = root.current;
    if (!row || !surface.current || !icon.current) return;
    const distance = -x;
    surface.current.style.transform = x === 0 ? '' : `translateX(${x}px)`;
    icon.current.style.transform = iconTransform(distance);
    icon.current.style.opacity = String(Math.max(0, Math.min(1, (distance - 14) / 34)));
    if (row.dataset['swipeActive'] !== String(x < 0)) row.dataset['swipeActive'] = String(x < 0);
    if (row.dataset['swipeDragging'] !== String(dragging))
      row.dataset['swipeDragging'] = String(dragging);
    if (row.dataset['swipeArmed'] !== String(armed)) row.dataset['swipeArmed'] = String(armed);
  }

  function visibleOffset(): number {
    const transform = surface.current && getComputedStyle(surface.current).transform;
    return transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m41 : 0;
  }

  useLayoutEffect(() => {
    if (disabled) {
      gesture.current = null;
      suppress.current = false;
    }
    if (!gesture.current && !committing) paint(!disabled && open ? -REVEAL : 0);
  }, [open, disabled, committing]);

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (
      disabled ||
      committing ||
      gesture.current ||
      event.button !== 0 ||
      (event.isTrusted && !event.isPrimary)
    )
      return;
    suppress.current = false;
    if ((event.target as Element).closest('[data-swipe-action]')) return;
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      origin: 0,
      offset: 0,
      wasOpen: open,
      horizontal: false,
      width: 0,
    };
    if (!open) onOpen(false);
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.horizontal) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SLOP) {
        gesture.current = null;
        return;
      }
      if (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      g.horizontal = true;
      // Re-grabbing a settling row starts at the displayed offset.
      g.origin = visibleOffset();
      g.width = event.currentTarget.clientWidth;
      suppress.current = true;
      if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
    }
    g.offset = Math.max(-g.width, Math.min(0, g.origin + dx));
    paint(g.offset, true, -g.offset >= commitDistance(g.width));
  }

  function handleCancel(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (g.horizontal) paint(g.wasOpen ? -REVEAL : 0);
  }

  function remove(offset: number, width: number) {
    if (!root.current || committing) return;
    paint(offset, true, true);
    animateDeparture(root.current, offset);
    setCommitting(true);
    paint(-width);
    const reset = () => setCommitting(false);
    void Promise.resolve(onDelete()).then(reset, reset);
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (!g.horizontal) return;
    if (-g.offset >= commitDistance(g.width)) {
      remove(g.offset, g.width);
      return;
    }
    const reveal = g.offset < -REVEAL / 2;
    onOpen(reveal);
    paint(reveal ? -REVEAL : 0);
  }

  return (
    <div
      ref={root}
      className="neu-swipe relative select-none overflow-hidden"
      data-swipe-committing={committing || undefined}
      inert={committing}
      style={{ touchAction: 'pan-y pinch-zoom' }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleCancel}
      onLostPointerCapture={(event) => {
        // Touch first captures on the pressed child. Moving capture to the
        // row also bubbles a loss event from that child.
        if (event.target === event.currentTarget) handleCancel(event);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !gesture.current?.horizontal) handleCancel(event);
      }}
      onClickCapture={(event) => {
        if (!suppress.current || event.detail === 0) return;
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
        disabled={!open || disabled || committing}
        className="absolute inset-0 flex items-center justify-end text-on-accent disabled:pointer-events-none"
        onClick={() => remove(visibleOffset(), root.current!.clientWidth)}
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
      </div>
    </div>
  );
}
