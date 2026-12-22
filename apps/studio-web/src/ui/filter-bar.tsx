import * as React from 'react';
import { cn } from 'cn';
import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  /** Matching items; shown as a small counter. */
  count?: number;
}

interface FilterBarProps<T extends string> {
  /** Accessible group name, also shown as a caption. */
  label: string;
  options: ReadonlyArray<FilterOption<T>>;
  /** Selected values; an empty array means "all". */
  value: readonly T[];
  onValueChange: (value: T[]) => void;
  className?: string;
}

/** Multi-select filter chips; nothing selected means no filtering. */
function FilterBar<T extends string>({
  label,
  options,
  value,
  onValueChange,
  className,
}: FilterBarProps<T>) {
  const id = React.useId();
  return (
    <div data-slot="filter-bar" className={cn('flex flex-col gap-1.5', className)}>
      <span
        id={id}
        className="text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase"
      >
        {label}
      </span>
      <ToggleGroupPrimitive
        aria-labelledby={id}
        multiple
        value={value}
        onValueChange={(next) =>
          onValueChange(
            next.filter((item): item is T => options.some((option) => option.value === item)),
          )
        }
        className="flex flex-wrap gap-1.5"
      >
        {options.map((option) => (
          <TogglePrimitive
            key={option.value}
            value={option.value}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 text-xs font-medium text-muted-foreground transition-[background-color,color,border-color,transform] outline-none select-none hover:bg-surface-3 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.97] data-pressed:border-primary/50 data-pressed:bg-primary/10 data-pressed:text-primary"
          >
            {option.label}
            {option.count !== undefined && (
              <span className="rounded-full bg-foreground/8 px-1.5 text-[0.65rem] tabular-nums">
                {option.count}
              </span>
            )}
          </TogglePrimitive>
        ))}
      </ToggleGroupPrimitive>
    </div>
  );
}

export { FilterBar };
