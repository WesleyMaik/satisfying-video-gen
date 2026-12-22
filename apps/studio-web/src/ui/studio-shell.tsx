import type * as React from 'react';
import { cn } from 'cn';
import { MotionConfig } from 'motion/react';

import { TooltipProvider } from './tooltip';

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
 * own, so the inspector stays in place while the list or the page scrolls.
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
            className={cn(
              'grid min-h-0 gap-3 p-3 pt-0',
              sidebar && inspector && 'grid-cols-[18rem_minmax(0,1fr)_22rem]',
              sidebar && !inspector && 'grid-cols-[18rem_minmax(0,1fr)]',
              !sidebar && inspector && 'grid-cols-[minmax(0,1fr)_22rem]',
              !sidebar && !inspector && 'grid-cols-1',
            )}
          >
            {sidebar && (
              <StudioColumn as="aside" label={sidebarLabel} slot="studio-sidebar">
                {sidebar}
              </StudioColumn>
            )}
            <main data-slot="studio-main" className="min-h-0 min-w-0 overflow-auto">
              {children}
            </main>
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
