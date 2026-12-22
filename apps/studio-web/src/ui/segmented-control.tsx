import * as React from 'react';
import { cn } from 'cn';
import { motion } from 'motion/react';
import { Radio as RadioPrimitive } from '@base-ui/react/radio';
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  /** Tooltip and accessible description. */
  title?: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onValueChange: (value: T) => void;
  size?: 'sm' | 'default';
  className?: string;
}

/** Pill-shaped single choice with a sliding highlight (Hero UI-like tabs look, radio semantics). */
function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onValueChange,
  size = 'default',
  className,
}: SegmentedControlProps<T>) {
  const indicatorId = React.useId();
  return (
    <RadioGroupPrimitive
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        const option = options.find((item) => item.value === next);
        if (option) onValueChange(option.value);
      }}
      data-slot="segmented-control"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full border border-border bg-surface-1 p-1',
        className,
      )}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <RadioPrimitive.Root
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            title={option.title}
            className={cn(
              "relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap text-muted-foreground outline-none select-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-checked:text-primary-foreground data-disabled:cursor-not-allowed data-disabled:opacity-40 [&_svg:not([class*='size-'])]:size-4",
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-sm',
            )}
          >
            {checked && (
              <motion.span
                layoutId={indicatorId}
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-primary shadow-glow"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">{option.label}</span>
          </RadioPrimitive.Root>
        );
      })}
    </RadioGroupPrimitive>
  );
}

export { SegmentedControl };
