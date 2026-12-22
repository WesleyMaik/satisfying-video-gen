import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { asObject, sameJson, type JsonObject } from "../lib/json";
import { nextItem, stepOf, type Field } from "../lib/schema-form";
import { Button } from "../ui/button";
import { ControlRow, JsonControl, NumberControl, RemoveButton, ResetButton, SelectControl, SliderControl, SwitchControl, TextControl } from "./controls";
import { AssetImage, OptionPicker } from "./option-picker";

const AUTO = "";

/** Form for any params schema. It writes only the values that differ from the defaults. */
export function SchemaForm({ fields, value, onChange }: { fields: readonly Field[]; value: JsonObject; onChange: (value: JsonObject) => void }) {
  return fields.filter(({ unusedWith }) => unusedWith === undefined || value[unusedWith] === undefined).map((field) => (
    <FieldControl
      key={field.key}
      field={field}
      value={value[field.key]}
      onChange={(next) => {
        const { [field.key]: _previous, ...others } = value;
        const redundant = next === undefined || (field.fallback !== undefined && sameJson(next, field.fallback));
        onChange(redundant ? others : { ...value, [field.key]: next });
      }}
    />
  ));
}

function FieldControl({ field, value, onChange }: { field: Field; value: unknown; onChange: (value: unknown) => void }) {
  const row = { label: field.label, hint: field.hint, onReset: field.optional && value !== undefined ? () => onChange(undefined) : undefined };
  const current = value ?? field.fallback;
  switch (field.kind) {
    case "boolean":
      return <SwitchControl {...row} checked={current === true} onChange={onChange} />;
    case "enum":
      if (field.options.some(({ image }) => image)) {
        return (
          <ControlRow {...row}>
            <OptionPicker
              label={field.label}
              value={typeof current === "string" ? current : undefined}
              options={field.options.map(({ image, ...option }) => ({ ...option, ...(image ? { picture: <AssetImage path={image} /> } : {}) }))}
              onChange={onChange}
            />
          </ControlRow>
        );
      }
      return (
        <SelectControl
          {...row}
          value={typeof current === "string" ? current : AUTO}
          options={[...(current === undefined ? [{ value: AUTO, label: "Automatic" }] : []), ...field.options]}
          onChange={(next) => onChange(next === AUTO ? undefined : next)}
        />
      );
    case "number":
      return typeof current === "number" && field.min !== undefined && field.max !== undefined && !field.exclusiveMin ? (
        <SliderControl {...row} value={current} min={field.min} max={field.max} step={stepOf(field)} onChange={onChange} />
      ) : (
        <NumberControl
          {...row}
          value={typeof current === "number" ? current : undefined}
          min={field.min}
          max={field.max}
          step={stepOf(field)}
          placeholder={field.optional ? "Automatic" : undefined}
          onChange={onChange}
        />
      );
    case "text":
      return <TextControl {...row} value={typeof current === "string" ? current : ""} maxLength={field.maxLength} placeholder={field.optional ? "Automatic" : undefined} onChange={(next) => onChange(next === "" && field.optional ? undefined : next)} />;
    case "group":
      return (
        <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-2.5">
          <legend className="px-1 text-xs font-medium text-muted-foreground">
            {field.label} <ResetButton {...row} />
          </legend>
          <SchemaForm fields={field.fields} value={asObject(current)} onChange={onChange} />
        </fieldset>
      );
    case "list":
      return <ListControl field={field} row={row} value={Array.isArray(current) ? current : []} automatic={current === undefined} onChange={onChange} />;
    case "json":
      return <JsonControl {...row} value={current} onChange={onChange} />;
  }
}

function ListControl({ field, row, value, automatic, onChange }: {
  field: Extract<Field, { kind: "list" }>;
  row: { label: string; hint?: string | undefined; onReset: (() => void) | undefined };
  value: readonly unknown[];
  automatic: boolean;
  onChange: (value: unknown[] | undefined) => void;
}) {
  const { item, minItems, maxItems } = field;
  const replace = (index: number, next: unknown): void => onChange(value.map((entry, i) => (i === index ? next : entry)));
  const remove = (index: number): void => {
    const next = value.filter((_, i) => i !== index);
    onChange(next.length < Math.max(minItems, 1) && field.optional ? undefined : next);
  };
  // The first press fills the smallest valid list, so the video keeps running.
  const add = (): void => {
    const next = [...value];
    do next.push(nextItem(field, next));
    while (next.length < minItems);
    onChange(next);
  };
  /** An entry already in the list is not offered twice. */
  const itemAt = (index: number): Field =>
    item.kind === "enum" ? { ...item, options: item.options.filter((option) => option.value === value[index] || !value.includes(option.value)) } : item;
  const picks = item.kind === "enum";
  const grouped = item.kind === "group";
  return (
    <ControlRow {...row} readout={automatic ? "Automatic" : value.length}>
      <ol className={grouped || picks ? "flex flex-col gap-2" : "grid grid-cols-2 gap-2"}>
        {value.map((entry, index) => {
          const removeButton = <RemoveButton label={`Remove ${row.label} ${index + 1}`} disabled={value.length <= minItems && !field.optional} onClick={() => remove(index)} />;
          return grouped ? (
            <li key={index} className="flex flex-col gap-3 rounded-xl border border-border bg-surface-1/60 p-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                #{index + 1}
                {removeButton}
              </div>
              <SchemaForm fields={item.fields} value={asObject(entry)} onChange={(next) => replace(index, next)} />
            </li>
          ) : (
            <li key={index} className="flex min-w-0 items-end gap-1 [&>:first-child]:flex-1">
              <FieldControl field={{ ...itemAt(index), label: `#${index + 1}` }} value={entry} onChange={(next) => next !== undefined && replace(index, next)} />
              {removeButton}
            </li>
          );
        })}
      </ol>
      <Button size="xs" variant="outline" className="self-start" disabled={maxItems !== undefined && value.length >= maxItems} onClick={add}>
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
        {automatic && picks ? "Choose" : "Add"}
      </Button>
    </ControlRow>
  );
}
