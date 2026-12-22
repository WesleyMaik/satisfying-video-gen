import * as React from 'react';
import { cn } from 'cn';
import { MotionConfig } from 'motion/react';

import { TooltipProvider } from './tooltip';
import { COLUMN_LIMITS, useColumnWidths, type SideColumn } from './use-column-widths';

interface StudioShellProps {
  /** Usually a `StudioHeader`. */
  header: React.ReactNode;
  /** Left column (lists, navigation). Omit for full-width pages. */
  sidebar?: React.ReactNode;
  /** Right column (inspector). Omit when the page has none. */
  inspector?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Accessible names of the side columns. */
  sidebarLabel?: string;
  inspectorLabel?: string;
}

/**
 * Full-viewport studio layout: a header row, then up to three columns. Each column scrolls on its
 * own, so the inspector stays in place while the list or the page scrolls. The borders between
 * columns can be dragged.
 */
function StudioShell({
  header,
  sidebar,
  inspector,
  children,
  className,
  sidebarLabel = 'Sidebar',
  inspectorLabel = 'Inspector',
}: StudioShellProps) {
  const [widths, setWidth] = useColumnWidths();
  // `minmax(0, …)` lets the side columns give way before the page scrolls sideways.
  const columns = [
    sidebar && `minmax(0, ${widths.sidebar}px) 0.75rem`,
    sidebar || inspector ? 'minmax(18rem, 1fr)' : 'minmax(0, 1fr)',
    inspector && `0.75rem minmax(0, ${widths.inspector}px)`,
  ].filter(Boolean);
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div
          data-slot="studio-shell"
          className={cn(
            'grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-background text-foreground',
            className,
          )}
        >
          {header}
          <div
            className="grid min-h-0 grid-rows-[minmax(0,1fr)] p-3 pt-0"
            style={{ gridTemplateColumns: columns.join(' ') }}
          >
            {sidebar && (
              <StudioColumn as="aside" label={sidebarLabel} slot="studio-sidebar">
                {sidebar}
              </StudioColumn>
            )}
            {sidebar && (
              <ColumnResizer column="sidebar" label={`Resize ${sidebarLabel.toLowerCase()}`} width={widths.sidebar} onResize={setWidth} />
            )}
            <main data-slot="studio-main" className="min-h-0 min-w-0 overflow-auto">
              {children}
            </main>
            {inspector && (
              <ColumnResizer column="inspector" label={`Resize ${inspectorLabel.toLowerCase()}`} width={widths.inspector} onResize={setWidth} />
            )}
            {inspector && (
              <StudioColumn as="aside" label={inspectorLabel} slot="studio-inspector">
                {inspector}
              </StudioColumn>
            )}
          </div>
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}

const KEY_STEP = 16;

/** Border between columns: drag it, use the arrow keys, or double-click to restore the width. */
function ColumnResizer({
  column,
  label,
  width,
  onResize,
}: {
  column: SideColumn;
  label: string;
  width: number;
  onResize: (column: SideColumn, width: number) => void;
}) {
  const { min, max, initial } = COLUMN_LIMITS[column];
  // The inspector grows toward the left.
  const direction = column === 'sidebar' ? 1 : -1;
  const drag = React.useRef<{ x: number; width: number } | null>(null);
  const stop = () => {
    drag.current = null;
  };
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize, double-click to reset"
      data-slot="column-resizer"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current) onResize(column, drag.current.width + (event.clientX - drag.current.x) * direction);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={() => onResize(column, initial)}
      onKeyDown={(event) => {
        const next = {
          ArrowLeft: width - KEY_STEP * direction,
          ArrowRight: width + KEY_STEP * direction,
          Home: min,
          End: max,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        onResize(column, next);
      }}
      className="group/resizer grid cursor-col-resize touch-none place-items-center outline-none select-none"
    >
      <span
        aria-hidden="true"
        className="h-12 w-1 rounded-full bg-border transition-[background-color,height] group-hover/resizer:h-24 group-hover/resizer:bg-primary/60 group-focus-visible/resizer:h-24 group-focus-visible/resizer:bg-primary group-active/resizer:bg-primary"
      />
    </div>
  );
}

/** A side column: a rounded surface whose content scrolls internally. */
function StudioColumn({
  as: Tag,
  label,
  slot,
  children,
}: {
  as: 'aside' | 'section';
  label: string;
  slot: string;
  children: React.ReactNode;
}) {
  return (
    <Tag
      aria-label={label}
      data-slot={slot}
      className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface-1 shadow-soft"
    >
      {children}
    </Tag>
  );
}

/** Fixed top area of a column (search, title); stays visible while the body scrolls. */
function StudioColumnHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="studio-column-header"
      className={cn('flex shrink-0 flex-col gap-3 border-b border-border p-3', className)}
      {...props}
    />
  );
}

/** Scrolling body of a column. */
function StudioColumnBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="studio-column-body"
      className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain p-3', className)}
      {...props}
    />
  );
}

/** Fixed bottom area of a column (hints, actions). */
function StudioColumnFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="studio-column-footer"
      className={cn('shrink-0 border-t border-border p-3 text-xs text-muted-foreground', className)}
      {...props}
    />
  );
}

export { StudioShell, StudioColumnHeader, StudioColumnBody, StudioColumnFooter };
