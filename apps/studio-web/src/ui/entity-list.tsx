import * as React from 'react';
import { cn } from 'cn';

import { useInView } from './use-in-view';

export interface EntityListItem {
  id: string;
  title: string;
  subtitle?: string;
  /** Avatar content; a function renders lazily when the row scrolls into view. */
  avatar?: React.ReactNode | (() => React.ReactNode);
  /** Small trailing elements (badges). */
  badges?: React.ReactNode;
}

interface EntityListProps {
  /** Accessible name of the list. */
  label: string;
  items: readonly EntityListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Rendered when `items` is empty. */
  empty?: React.ReactNode;
  /** When set, rows can be dragged; the drop target reads the item ID under this data type. */
  dragType?: string;
  className?: string;
}

function Avatar({ avatar }: { avatar: EntityListItem['avatar'] }) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const content = typeof avatar === 'function' ? (seen ? avatar() : null) : avatar;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2 text-xs font-semibold text-muted-foreground"
    >
      {content}
    </span>
  );
}

/**
 * Selectable rows with avatar, title, subtitle and badges. Up and Down arrows move between rows,
 * Home and End jump to the ends; the selected row is marked with `aria-current`. With `dragType`,
 * rows are also draggable (the item ID is the drag data).
 */
function EntityList({
  label,
  items,
  selectedId,
  onSelect,
  empty,
  dragType,
  className,
}: EntityListProps) {
  const list = React.useRef<HTMLUListElement>(null);
  const onKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLButtonElement>('button[data-entity]') ?? []),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined || !buttons.length) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus();
  };
  if (!items.length) return <>{empty}</>;
  return (
    <ul
      ref={list}
      aria-label={label}
      onKeyDown={onKeyDown}
      data-slot="entity-list"
      className={cn('flex flex-col gap-1', className)}
    >
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <li key={item.id}>
            <button
              type="button"
              data-entity={item.id}
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect(item.id)}
              draggable={dragType ? true : undefined}
              onDragStart={
                dragType
                  ? (event) => {
                      event.dataTransfer.setData(dragType, item.id);
                      event.dataTransfer.effectAllowed = 'copy';
                    }
                  : undefined
              }
              className={cn(
                'group/entity flex w-full cursor-pointer items-center gap-3 rounded-xl border border-transparent p-1.5 pr-2.5 text-left outline-none transition-[background-color,border-color,transform] duration-150 hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98]',
                selected && 'border-primary/40 bg-primary/8 hover:bg-primary/10',
              )}
            >
              {item.avatar !== undefined && <Avatar avatar={item.avatar} />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn('truncate text-sm font-medium', selected && 'text-primary')}>
                  {item.title}
                </span>
                {item.subtitle && (
                  <span className="truncate font-mono text-[0.7rem] text-muted-foreground">
                    {item.subtitle}
                  </span>
                )}
              </span>
              {item.badges && (
                <span className="flex shrink-0 items-center gap-1">{item.badges}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export { EntityList };
