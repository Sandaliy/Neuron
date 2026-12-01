import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { ChevronRight, GripVertical, MoreHorizontal } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { DeckNode } from '@neuron/shared';

import { useTranslate } from '../../i18n/locale';
import { describe } from '../../lib/api';
import { cssDuration } from '../../lib/css-duration';
import { findDeck, moveProblem } from '../../lib/decks';
import { motionIsReduced } from '../../preferences/motion';
import { CollectionIcon, collectionSurface } from '../../ui/collection';
import { Row } from '../../ui/row';
import { useToast } from '../../ui/toast';

import type { useDeckActions } from '../../lib/decks';
import type { ReactNode, Ref } from 'react';

interface DropTarget {
  readonly parentId: string | null;
  readonly beforeId: string | null;
  readonly invalid?: boolean;
}

interface Position {
  readonly x: number;
  readonly y: number;
}

function positionOf(row: HTMLElement): Position {
  const bounds = row.getBoundingClientRect();
  return { x: bounds.left + window.scrollX, y: bounds.top + window.scrollY };
}

function settleRow(row: HTMLElement, from: Position, to: Position, drag: boolean) {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  if ((!dx && !dy) || Math.abs(dx) > (drag ? 160 : 40) || Math.abs(dy) > (drag ? 192 : 96)) return;
  const style = getComputedStyle(row);
  row.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
    duration: cssDuration(style.getPropertyValue('--dur-2'), 160),
    easing: style.getPropertyValue('--ease-enter').trim(),
  });
}

export function CollectionDrag({
  tree,
  children,
  actions,
  readOnly = false,
}: {
  readonly tree: readonly DeckNode[];
  readonly children: ReactNode;
  readonly actions: ReturnType<typeof useDeckActions>;
  readonly readOnly?: boolean;
}) {
  const [active, setActive] = useState<{ id: string; expanded: boolean }>();
  const preview = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, Position>());
  const placed = useRef<{ id: string; position: Position } | undefined>(undefined);
  useLayoutEffect(() => {
    const next = new Map<string, Position>();
    const reduced = motionIsReduced();
    for (const row of document.querySelectorAll<HTMLElement>('[data-collection-id]')) {
      const id = row.dataset['collectionId']!;
      const point = positionOf(row);
      const landing = placed.current?.id === id ? placed.current : undefined;
      const previous = landing?.position ?? positions.current.get(id);
      next.set(id, point);
      if (!readOnly && !reduced && previous) settleRow(row, previous, point, !!landing);
    }
    positions.current = next;
    placed.current = undefined;
  }, [tree, readOnly]);
  const releaseTarget = useRef<DropTarget | null | undefined>(undefined);
  // The grip has no tap action. Taking hold at pointerdown keeps the first
  // movement in the drag instead of spending it activating the sensor.
  const sensors = useSensors(useSensor(PointerSensor));
  const toast = useToast();
  const t = useTranslate();

  // Collision updates can lag the pointer. Hit-test the release in the capture
  // phase, before the sensor finishes the drag and removes the markers.
  useLayoutEffect(() => {
    if (!active) return undefined;
    const hitTest = (event: PointerEvent) => {
      const marker = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-drop-target]')?.dataset['dropTarget'];
      releaseTarget.current = marker ? (dropTargetFromId(tree, active.id, marker) ?? null) : null;
    };
    document.addEventListener('pointerup', hitTest, true);
    return () => document.removeEventListener('pointerup', hitTest, true);
  }, [active, tree]);

  function settleBack(id: string) {
    const visible = preview.current;
    const row = document.querySelector<HTMLElement>(`[data-collection-id="${CSS.escape(id)}"]`);
    if (visible && row && !motionIsReduced())
      settleRow(row, positionOf(visible), positionOf(row), true);
  }

  const activeDeck = active && !readOnly ? findDeck(tree, active.id) : undefined;

  return (
    <DndContext
      sensors={readOnly ? [] : sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => {
        releaseTarget.current = undefined;
        setActive({ id: String(active.id), expanded: active.data.current?.['expanded'] === true });
      }}
      onDragCancel={({ active }) => {
        settleBack(String(active.id));
        releaseTarget.current = undefined;
        setActive(undefined);
      }}
      onDragEnd={({ active, over }) => {
        const id = String(active.id);
        setActive(undefined);
        if (readOnly) return;
        const target =
          releaseTarget.current !== undefined
            ? releaseTarget.current
            : dropTargetFromId(tree, id, String(over?.id ?? ''));
        releaseTarget.current = undefined;
        if (!target || target.invalid) {
          settleBack(id);
          return;
        }
        if (preview.current) placed.current = { id, position: positionOf(preview.current) };
        void actions.move
          .mutateAsync({
            id,
            parentId: target.parentId,
            beforeId: target.beforeId,
          })
          .catch((error) => toast.show(t(describe(error).key, describe(error).values), 'danger'));
      }}
    >
      {children}
      <DragOverlay dropAnimation={null} className="pointer-events-none">
        {activeDeck && (
          <CollectionPreview deck={activeDeck} expanded={active!.expanded} preview={preview} />
        )}
      </DragOverlay>
    </DndContext>
  );
}

/**
 * Pointer collision can briefly report the row itself while the drop marker is
 * being reconciled. Keep the marker id self describing so a release in that
 * frame still performs the same single, exact move.
 */
function dropTargetFromId(
  tree: readonly DeckNode[],
  movingId: string,
  id: string,
): DropTarget | undefined {
  const [kind, targetId] = id.split(':');
  if (!targetId || !['before', 'after', 'inside'].includes(kind ?? '')) return undefined;
  const target = findDeck(tree, targetId);
  if (!target) return undefined;
  const parentId = kind === 'inside' ? target.id : target.parentId;
  const problem = moveProblem(tree, movingId, parentId);
  return {
    parentId,
    beforeId: kind === 'before' ? target.id : null,
    invalid: (problem !== undefined && problem !== 'same') || target.id === movingId,
  };
}

export function CollectionHandle({
  deck,
  disabled = false,
  expanded,
}: {
  readonly deck: DeckNode;
  readonly disabled?: boolean;
  readonly expanded: boolean;
}) {
  const t = useTranslate();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: deck.id,
    disabled,
    data: { expanded },
  });
  const setHandle = useCallback(
    (node: HTMLSpanElement | null) =>
      setNodeRef(node?.closest<HTMLElement>('[data-collection-row]') ?? null),
    [setNodeRef],
  );
  return (
    <span data-dragging={isDragging} ref={setHandle}>
      <button
        disabled={disabled}
        ref={setActivatorNodeRef}
        type="button"
        data-tone="text"
        {...attributes}
        {...listeners}
        aria-label={t('library.drag', { name: deck.name })}
        className="-mx-8 flex size-44 shrink-0 touch-none items-center justify-center text-tertiary"
        style={{ WebkitTouchCallout: 'none' }}
      >
        <GripVertical size={12} strokeWidth={1.5} />
      </button>
    </span>
  );
}

export function CollectionDrop({
  tree,
  id,
  parentId,
  beforeId,
  position,
}: {
  readonly tree: readonly DeckNode[];
  readonly id: string;
  readonly parentId: string | null;
  readonly beforeId: string | null;
  readonly position: 'before' | 'inside' | 'after';
}) {
  const { active } = useDndContext();
  const problem = active ? moveProblem(tree, String(active.id), parentId) : undefined;
  const invalid =
    !!active && ((problem !== undefined && problem !== 'same') || beforeId === active.id);
  const { setNodeRef, isOver } = useDroppable({
    id,
    disabled: invalid,
    data: { parentId, beforeId, invalid },
  });
  if (!active || invalid) return null;
  const positionClass =
    position === 'before'
      ? '-top-16 h-32 z-30'
      : position === 'inside'
        ? 'inset-y-0 z-20'
        : '-bottom-16 h-32 z-30';
  return (
    <div
      ref={setNodeRef}
      data-drop-target={id}
      aria-hidden="true"
      className={`pointer-events-auto absolute left-0 right-0 transition-colors dur-control ${positionClass} flex items-center ${position === 'inside' && isOver ? 'rounded-12 bg-fill-accent-quiet ring-1 ring-inset ring-accent' : ''}`}
    >
      {position !== 'inside' && (
        <div
          className={`h-4 w-full rounded-full bg-fill-accent-quiet ring-1 ring-inset ring-accent transition-opacity dur-control ${isOver ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}

function deckCount(folder: DeckNode): number {
  return folder.children.reduce(
    (total, child) => total + (child.kind === 'deck' ? 1 : deckCount(child)),
    0,
  );
}

/**
 * What travels under the finger: the row itself, lifted.
 *
 * It used to be a generic list row with a different surface, a review count
 * where the Library shows a note count, and its own grip, so picking a Folder
 * up visibly turned it into something else. This draws the Library row's
 * surface, type and furniture, with nothing interactive in it, and lets the
 * stylesheet lift it.
 */
function CollectionPreview({
  deck,
  expanded,
  preview,
}: {
  readonly deck: DeckNode;
  readonly expanded: boolean;
  readonly preview: Ref<HTMLDivElement>;
}) {
  const t = useTranslate();
  const folder = deck.kind === 'folder';
  return (
    <div
      ref={preview}
      data-collection-preview=""
      aria-hidden="true"
      inert
      className="pointer-events-none w-full"
    >
      <Row
        standalone={false}
        className={`${collectionSurface(deck.kind)} ${folder ? 'min-h-96 py-12' : 'min-h-72 py-8'} gap-4 px-8`}
        title={
          <span
            className={
              folder
                ? 'block whitespace-normal text-17 font-semibold leading-snug'
                : 'block whitespace-normal text-17 leading-snug'
            }
          >
            {deck.name}
          </span>
        }
        subtitle={
          <span className="block whitespace-normal text-13 leading-read text-secondary">
            {[
              folder
                ? t(deckCount(deck) === 1 ? 'library.oneDeck' : 'library.deckCount', {
                    count: deckCount(deck),
                  })
                : '',
              deck.noteCount === undefined
                ? ''
                : t(deck.noteCount === 1 ? 'library.oneNote' : 'library.noteCount', {
                    count: deck.noteCount,
                  }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        }
        leading={
          <>
            <span className="-mx-8 flex size-44 shrink-0 items-center justify-center text-tertiary">
              <GripVertical size={12} strokeWidth={1.5} aria-hidden="true" />
            </span>
            {folder && deck.children.length > 0 ? (
              <span className="flex min-h-44 w-56 shrink-0 items-center justify-center gap-4 text-secondary">
                <ChevronRight
                  size={12}
                  aria-hidden="true"
                  className={expanded ? 'rotate-90' : ''}
                />
                <CollectionIcon kind="folder" />
              </span>
            ) : (
              <span className="flex size-44 shrink-0 items-center justify-center">
                <CollectionIcon kind={deck.kind} />
              </span>
            )}
          </>
        }
        trailing={
          <span className="flex size-44 shrink-0 items-center justify-center text-secondary">
            <MoreHorizontal size={20} strokeWidth={1.5} aria-hidden="true" />
          </span>
        }
      />
    </div>
  );
}
