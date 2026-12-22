import * as React from 'react';
import { cn } from 'cn';

import icon from './brand.svg';

interface StudioHeaderProps {
  /** Tool name shown under the brand, e.g. "Video Studio". */
  title: string;
  /** Center area: mode tabs or navigation. */
  children?: React.ReactNode;
  /** Right area: status, popovers, primary actions. */
  actions?: React.ReactNode;
  className?: string;
}

/** Wordmark in the display face, with the last word in the primary color. */
function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn('font-heading text-base font-bold tracking-tight', className)}>
      Satisfying
      <span className="text-primary">Studio</span>
    </span>
  );
}

/** Studio top bar: icon and wordmark with the tool name, a center slot and an actions slot. */
function StudioHeader({ title, children, actions, className }: StudioHeaderProps) {
  return (
    <header
      data-slot="studio-header"
      className={cn('topbar flex h-16 items-center gap-4 px-4', className)}
    >
      <div className="flex min-w-0 items-center gap-3">
        <img
          src={icon}
          alt=""
          width={36}
          height={36}
          className="size-9 shrink-0 -rotate-3 rounded-xl shadow-sticker ring-2 ring-black"
        />
        <div className="flex min-w-0 flex-col leading-tight">
          <BrandMark />
          <span className="truncate text-xs text-muted-foreground">{title}</span>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center">{children}</div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </header>
  );
}

export { StudioHeader, BrandMark };
