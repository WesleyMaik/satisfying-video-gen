import * as React from 'react';
import { cn } from 'cn';
import { motion } from 'motion/react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Tick02Icon } from '@hugeicons/core-free-icons';
import { Radio as RadioPrimitive } from '@base-ui/react/radio';
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group';
import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group';

import { useInView } from './use-in-view';

export interface OptionCardOption<T extends string> {
  value: T;
  label: string;
  /** Secondary line or tooltip text. */
  hint?: string;
  disabled?: boolean;
  /**
   * Illustration. A function renders lazily, the first time the card scrolls into view, so heavy
   * thumbnails (SVG characters) cost nothing until seen.
   */
  thumbnail?: React.ReactNode | (() => React.ReactNode);
}

interface OptionCardGroupBaseProps<T extends string> {
  /** Accessible group name. */
  label: string;
  options: ReadonlyArray<OptionCardOption<T>>;
  /** Grid columns (default 3). */
  columns?: number;
  /** Card layout: a square thumbnail above the label, or a compact row with a small thumbnail. */
  layout?: 'tile' | 'row';
  className?: string;
}

interface OptionCardGroupProps<T extends string> extends OptionCardGroupBaseProps<T> {
  value: T | null;
  onValueChange: (value: T) => void;
}

interface OptionCardToggleGroupProps<T extends string> extends OptionCardGroupBaseProps<T> {
  value: readonly T[];
  onValueChange: (value: T[]) => void;
}

const cardClass =
  'group/option-card relative flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-xl border border-border bg-surface-2 p-2 px-3 text-left outline-none select-none transition-[background-color,border-color,box-shadow,transform] duration-150 hover:border-foreground/15 hover:bg-surface-3 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.97] data-checked:border-primary/60 data-checked:bg-primary/8 data-pressed:border-primary/60 data-pressed:bg-primary/8 data-disabled:cursor-not-allowed data-disabled:opacity-40 data-disabled:active:scale-100';

const rowClass = 'flex-row items-center gap-2 pr-2';

function Thumbnail({
  thumbnail,
  layout,
}: {
  thumbnail: OptionCardOption<string>['thumbnail'];
  layout: 'tile' | 'row';
}) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const content = typeof thumbnail === 'function' ? (seen ? thumbnail() : null) : thumbnail;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-1 text-muted-foreground transition-colors group-data-checked/option-card:text-primary group-data-pressed/option-card:text-primary [&_svg:not([class*='size-'])]:size-5",
        layout === 'tile' ? 'aspect-[4/5] w-full' : 'size-8 rounded-lg',
      )}
    >
      {content}
    </span>
  );
}

function CardBody({
  option,
  layout,
  checked,
  indicatorId,
}: {
  option: OptionCardOption<string>;
  layout: 'tile' | 'row';
  checked: boolean;
  indicatorId?: string;
}) {
  return (
    <>
      {indicatorId && checked && (
        <motion.span
          layoutId={indicatorId}
          transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl shadow-glow"
        />
      )}
      {option.thumbnail !== undefined && <Thumbnail thumbnail={option.thumbnail} layout={layout} />}
      <span className={cn('flex min-w-0 flex-col', layout === 'tile' && 'px-1 pb-0.5')}>
        <span
          className={cn(
            'text-xs font-medium',
            layout === 'tile' ? 'line-clamp-2 leading-tight break-words' : 'truncate',
          )}
        >
          {option.label}
        </span>
        {option.hint && (
          <span
            className={cn('text-[0.7rem] text-muted-foreground', layout === 'row' ? 'truncate' : 'mt-0.5 leading-snug')}
          >
            {option.hint}
          </span>
        )}
      </span>
      {checked && (
        <span
          aria-hidden="true"
          className="absolute top-2.5 right-2.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"
        >
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={3} className="size-3" />
        </span>
      )}
    </>
  );
}

const gridStyle = (columns: number): React.CSSProperties => ({
  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
});

/** Single-choice illustrated cards (a radio group: arrow keys move, Space selects). */
function OptionCardGroup<T extends string>({
  label,
  options,
  value,
  onValueChange,
  columns = 3,
  layout = 'tile',
  className,
}: OptionCardGroupProps<T>) {
  const indicatorId = React.useId();
  return (
    <RadioGroupPrimitive
      aria-label={label}
      value={value ?? ''}
      onValueChange={(next) => {
        const option = options.find((item) => item.value === next);
        if (option) onValueChange(option.value);
      }}
      data-slot="option-card-group"
      className={cn('grid gap-2', className)}
      style={gridStyle(columns)}
    >
      {options.map((option) => (
        <RadioPrimitive.Root
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          title={option.hint ?? option.label}
          data-slot="option-card"
          className={cn(cardClass, layout === 'row' && rowClass)}
        >
          <CardBody
            option={option}
            layout={layout}
            checked={option.value === value}
            indicatorId={indicatorId}
          />
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  );
}

/** Multiple-choice illustrated cards (toggle buttons with `aria-pressed`). */
function OptionCardToggleGroup<T extends string>({
  label,
  options,
  value,
  onValueChange,
  columns = 3,
  layout = 'tile',
  className,
}: OptionCardToggleGroupProps<T>) {
  return (
    <ToggleGroupPrimitive
      aria-label={label}
      multiple
      value={value}
      onValueChange={(next) =>
        onValueChange(
          options.filter((option) => next.includes(option.value)).map((option) => option.value),
        )
      }
      data-slot="option-card-toggle-group"
      className={cn('grid gap-2', className)}
      style={gridStyle(columns)}
    >
      {options.map((option) => (
        <TogglePrimitive
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          title={option.hint ?? option.label}
          data-slot="option-card"
          className={cn(cardClass, layout === 'row' && rowClass)}
        >
          <CardBody option={option} layout={layout} checked={value.includes(option.value)} />
        </TogglePrimitive>
      ))}
    </ToggleGroupPrimitive>
  );
}

export { OptionCardGroup, OptionCardToggleGroup };
