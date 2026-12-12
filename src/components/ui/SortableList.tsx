'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DragStart,
  type DragUpdate,
  type DropResult,
  type ResponderProvided,
} from '@hello-pangea/dnd';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

import { cn } from '@/lib/utils';

import { buttonStyles, focusOutline } from './controlStyles';

/*
 * The one way to reorder a list by dragging, following Apple's drag-and-drop guidance
 * (https://developer.apple.com/design/human-interface-guidelines/drag-and-drop):
 * - the grip is the only drag handle, so the row's own buttons never sit inside a button;
 * - the lifted row is translucent and floats with the hard shadow;
 * - a drop where the row started saves nothing;
 * - every pick-up, move and drop is announced with the row's name and place;
 * - `MoveButtons` is the way to do the same without dragging.
 */

/** A copy of `items` with the entry at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}

const usageInstructions =
  'Press space to pick it up. The arrow keys move it, space drops it and Escape puts it back.';

const liftedRow = 'rounded-cut-float border-foreground opacity-90 shadow-hard';

const grip = `inline-flex size-11 shrink-0 cursor-grab items-center justify-center text-muted-foreground active:cursor-grabbing ${focusOutline}`;

interface SortableListProps<T> {
  items: readonly T[];
  getId: (item: T) => string;
  getName: (item: T) => string;
  /** A real move only: a drop where the row started never calls it. */
  onMove: (from: number, to: number) => void;
  /** While a save is in flight a drop is refused, but the grips stay focusable. */
  busy?: boolean;
  label: string;
  className?: string;
  rowClassName?: string;
  /** `handle` is the row's grip; place it in the row. */
  renderRow: (item: T, index: number, handle: ReactNode) => ReactNode;
}

export function SortableList<T>({
  items,
  getId,
  getName,
  onMove,
  busy = false,
  label,
  className,
  rowClassName,
  renderRow,
}: SortableListProps<T>) {
  const nameAt = (index: number) => {
    const item = items[index];
    return item === undefined ? 'Item' : getName(item);
  };
  const place = (index: number) => `position ${index + 1} of ${items.length}`;

  // The library reads these on every event, and `announce` must be called before they return.
  const onDragStart = (start: DragStart, provided: ResponderProvided) => {
    provided.announce(`Picked up ${nameAt(start.source.index)}, ${place(start.source.index)}.`);
  };

  const onDragUpdate = (update: DragUpdate, provided: ResponderProvided) => {
    const name = nameAt(update.source.index);
    provided.announce(
      update.destination
        ? `${name}, ${place(update.destination.index)}.`
        : `${name} is outside the list. Drop it to put it back.`
    );
  };

  const onDragEnd = (result: DropResult, provided: ResponderProvided) => {
    // Find the row by id, not the index it was lifted from: the list can change under a drag
    // (in the draft room another club can draft a queued player), and the old index would move
    // the wrong row.
    const from = items.findIndex((item) => getId(item) === result.draggableId);
    if (from === -1) {
      provided.announce('Nothing moved. That item has left the list.');
      return;
    }
    const name = nameAt(from);
    const to = result.destination
      ? Math.min(result.destination.index, items.length - 1)
      : undefined;
    if (to === undefined || result.reason === 'CANCEL') {
      provided.announce(`${name} is back at position ${from + 1}.`);
    } else if (to === from) {
      provided.announce(`${name} stays at position ${from + 1}.`);
    } else if (busy) {
      provided.announce(`Still saving. ${name} stays at position ${from + 1}.`);
    } else {
      onMove(from, to);
      provided.announce(`Moved ${name} to ${place(to)}.`);
    }
  };

  return (
    <DragDropContext
      onDragStart={onDragStart}
      onDragUpdate={onDragUpdate}
      onDragEnd={onDragEnd}
      dragHandleUsageInstructions={usageInstructions}
    >
      <Droppable droppableId={label}>
        {(drop) => (
          <ol ref={drop.innerRef} {...drop.droppableProps} aria-label={label} className={className}>
            {items.map((item, index) => {
              const id = getId(item);
              return (
                <Draggable key={id} draggableId={id} index={index}>
                  {(drag, snapshot) => (
                    <li
                      ref={drag.innerRef}
                      {...drag.draggableProps}
                      className={cn(rowClassName, snapshot.isDragging && liftedRow)}
                    >
                      {renderRow(
                        item,
                        index,
                        // A span, not a button: the library will not start a drag on a button.
                        <span
                          {...drag.dragHandleProps}
                          aria-label={`Reorder ${getName(item)}`}
                          className={grip}
                        >
                          <GripVertical className="size-5" aria-hidden="true" />
                        </span>
                      )}
                    </li>
                  )}
                </Draggable>
              );
            })}
            {drop.placeholder}
          </ol>
        )}
      </Droppable>
    </DragDropContext>
  );
}

interface MoveButtonsProps {
  name: string;
  index: number;
  count: number;
  /** Ends each button's name: "Move Alpha up in draft order". */
  listName: string;
  /** While a save is in flight the buttons ignore presses but keep focus. */
  busy?: boolean;
  onMove: (from: number, to: number) => void;
}

/** Up and down buttons: the way to reorder a `SortableList` without dragging. */
export function MoveButtons({
  name,
  index,
  count,
  listName,
  busy = false,
  onMove,
}: MoveButtonsProps) {
  const up = useRef<HTMLButtonElement>(null);
  const down = useRef<HTMLButtonElement>(null);
  const refocus = useRef<'up' | 'down' | null>(null);

  // Moving a row can re-insert its node, which drops focus, and a button that reaches the end of
  // the list is disabled. Focus goes back to the pressed button, or its partner at an end.
  useEffect(() => {
    if (!refocus.current) return;
    const [pressed, partner] =
      refocus.current === 'up' ? [up.current, down.current] : [down.current, up.current];
    refocus.current = null;
    (pressed && !pressed.disabled ? pressed : partner)?.focus();
  }, [index]);

  const move = (direction: 'up' | 'down') => {
    if (busy) return;
    refocus.current = direction;
    onMove(index, direction === 'up' ? index - 1 : index + 1);
  };

  const control = cn(buttonStyles({ size: 'sm' }), 'size-11 shrink-0 px-0');

  return (
    <>
      <button
        ref={up}
        type="button"
        onClick={() => move('up')}
        disabled={index === 0}
        aria-disabled={busy || undefined}
        aria-label={`Move ${name} up in ${listName}`}
        className={control}
      >
        <ArrowUp className="size-5" aria-hidden="true" />
      </button>
      <button
        ref={down}
        type="button"
        onClick={() => move('down')}
        disabled={index === count - 1}
        aria-disabled={busy || undefined}
        aria-label={`Move ${name} down in ${listName}`}
        className={control}
      >
        <ArrowDown className="size-5" aria-hidden="true" />
      </button>
    </>
  );
}
