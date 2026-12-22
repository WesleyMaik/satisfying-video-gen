import { Cancel01Icon, RotateLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type HugeiconsIconProps } from "@hugeicons/react";
import { cn } from "cn";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { NativeSelect, NativeSelectOption } from "../ui/native-select";
import { Slider } from "../ui/slider";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";

interface ControlProps {
  label: string;
  hint?: ReactNode;
  /** Shows a button that returns to the default; absent when already there. */
  onReset?: (() => void) | undefined;
}

export function ResetButton({ label, onReset }: Pick<ControlProps, "label" | "onReset">) {
  if (!onReset) return null;
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={`Reset ${label} to default`}
      title="Reset to default"
      className="rounded-md p-0.5 text-primary outline-none hover:bg-primary/15 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <HugeiconsIcon icon={RotateLeft01Icon} strokeWidth={2} className="size-3" />
    </button>
  );
}

/** Label above a control, with a reset button and an optional readout. */
export function ControlRow({ label, hint, onReset, readout, children }: ControlProps & { readout?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          <span className="truncate">{label}</span>
          <ResetButton label={label} onReset={onReset} />
        </span>
        {readout !== undefined && <span className="font-mono text-[0.7rem] text-foreground/80 tabular-nums">{readout}</span>}
      </div>
      {children}
      {hint && <p className="text-[0.7rem] leading-snug text-muted-foreground/80">{hint}</p>}
    </div>
  );
}

export function TextControl({ value, onChange, placeholder, multiline, mono, maxLength, ...row }: ControlProps & {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  multiline?: boolean;
  mono?: boolean;
  maxLength?: number | undefined;
}) {
  const shared = { "aria-label": row.label, value, placeholder, maxLength, className: mono ? "font-mono" : undefined };
  return (
    <ControlRow {...row}>
      {multiline ? <Textarea {...shared} rows={2} onChange={(event) => onChange(event.target.value)} /> : <Input {...shared} onChange={(event) => onChange(event.target.value)} />}
    </ControlRow>
  );
}

export function SliderControl({ value, onChange, min, max, step, format, ...row }: ControlProps & {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
}) {
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  // Steps start at `min`, so the last one can fall short of `max` or carry float noise.
  const clean = (next: number): number => Math.min(max, Math.max(min, Number(next.toFixed(decimals))));
  return (
    <ControlRow {...row} readout={format ? format(value) : String(Number(value.toFixed(3)))}>
      <Slider aria-label={row.label} value={value} min={min} max={max} step={step} onValueChange={(next) => onChange(clean(Array.isArray(next) ? (next[0] ?? value) : next))} />
    </ControlRow>
  );
}

/** Keeps what is being typed; only a complete number is reported. */
export function NumberControl({ value, onChange, min, max, step, placeholder, ...row }: ControlProps & {
  value: number | undefined;
  /** `undefined` when the field is emptied. */
  onChange: (value: number | undefined) => void;
  min?: number | undefined;
  max?: number | undefined;
  step?: number;
  placeholder?: string | undefined;
}) {
  const [text, setText] = useState(String(value ?? ""));
  const shown = text.trim() === "" ? undefined : Number(text);
  useEffect(() => {
    if (shown !== value) setText(String(value ?? ""));
    // Only an outside change may replace the text.
  }, [value]);
  return (
    <ControlRow {...row}>
      <Input
        type="number"
        aria-label={row.label}
        className="font-mono"
        value={text}
        min={min}
        max={max}
        step={step ?? "any"}
        placeholder={placeholder}
        onChange={(event) => {
          setText(event.target.value);
          if (event.target.value.trim() === "") onChange(undefined);
          else if (Number.isFinite(event.target.valueAsNumber)) onChange(event.target.valueAsNumber);
        }}
        onBlur={() => setText(String(value ?? ""))}
      />
    </ControlRow>
  );
}

export function SwitchControl({ label, hint, onReset, checked, onChange }: ControlProps & { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1 text-sm">
          {label}
          <ResetButton label={label} onReset={onReset} />
        </span>
        {hint && <span className="text-[0.7rem] leading-snug text-muted-foreground">{hint}</span>}
      </span>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function SelectControl({ value, options, onChange, action, ...row }: ControlProps & {
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  /** Button beside the list. */
  action?: ReactNode;
}) {
  return (
    <ControlRow {...row}>
      <div className="flex items-center gap-2 [&>:first-child]:min-w-0 [&>:first-child]:flex-1">
        <NativeSelect className="w-full" aria-label={row.label} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => (
            <NativeSelectOption key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {action}
      </div>
    </ControlRow>
  );
}

export function ColorControl({ value, onChange, ...row }: ControlProps & { value: string; onChange: (value: string) => void }) {
  return (
    <ControlRow {...row}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${row.label} picker`}
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          onChange={(event) => onChange(event.target.value)}
          className="size-9 shrink-0 cursor-pointer rounded-xl border border-input bg-transparent p-1"
        />
        <Input aria-label={row.label} value={value} className="min-w-0 font-mono" onChange={(event) => onChange(event.target.value)} />
      </div>
    </ControlRow>
  );
}

/** Raw JSON for shapes without a control; reported once it parses. */
export function JsonControl({ value, onChange, ...row }: ControlProps & { value: unknown; onChange: (value: unknown) => void }) {
  const serialized = JSON.stringify(value, null, 2) ?? "";
  const [text, setText] = useState(serialized);
  const [broken, setBroken] = useState(false);
  const written = useRef(serialized);
  useEffect(() => {
    if (serialized === written.current) return;
    written.current = serialized;
    setText(serialized);
    setBroken(false);
  }, [serialized]);
  return (
    <ControlRow {...row} hint={broken ? <span className="text-destructive">Not valid JSON yet; the last valid value is in use.</span> : row.hint}>
      <Textarea
        aria-label={row.label}
        aria-invalid={broken}
        className="font-mono text-xs"
        rows={4}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          try {
            const next: unknown = JSON.parse(event.target.value);
            written.current = JSON.stringify(next, null, 2);
            setBroken(false);
            onChange(next);
          } catch {
            setBroken(true);
          }
        }}
      />
    </ControlRow>
  );
}

export function RemoveButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button size="icon-xs" variant="ghost" aria-label={label} title={label} disabled={disabled ?? false} onClick={onClick} className="hover:text-destructive">
      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
    </Button>
  );
}

export type Icon = HugeiconsIconProps["icon"];

/** Collapsible inspector section. `defaultOpen` turning true opens it; only the user closes it. */
export function Section({ title, icon, defaultOpen = false, children }: { title: string; icon: Icon; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="group rounded-2xl border border-border bg-surface-2/60">
      <summary className="flex list-none items-center justify-between rounded-2xl px-3.5 py-3 tracking-tight outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 font-heading text-sm font-semibold">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
            <HugeiconsIcon icon={icon} strokeWidth={2} className="size-3.5" />
          </span>
          {title}
        </span>
        <span aria-hidden="true" className="text-muted-foreground transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="flex flex-col gap-3.5 px-3.5 pb-4">{children}</div>
    </details>
  );
}

export function Notice({ tone, children, className }: { tone: "error" | "warning" | "info"; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-2 rounded-xl border p-2.5 text-xs leading-snug",
        tone === "error" && "border-destructive/40 bg-destructive/10 text-destructive",
        tone === "warning" && "border-warning/30 bg-warning/10 text-warning",
        tone === "info" && "border-primary/30 bg-primary/10 text-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}
