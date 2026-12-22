import type { ChoiceOption } from "@sve/formats";
import { z } from "zod";
import { isObject, type JsonObject } from "./json";

interface FieldBase {
  key: string;
  label: string;
  hint?: string;
  /** Value the engine uses when the key is absent. */
  fallback?: unknown;
  /** True when the key may stay out of the JSON. */
  optional: boolean;
  /** Key of a sibling that, once set, makes this one useless. */
  unusedWith?: string;
}

/** One control of a generated form. */
export type Field = FieldBase &
  (
    | { kind: "boolean" }
    | { kind: "enum"; options: ChoiceOption[] }
    | { kind: "number"; integer: boolean; min?: number; max?: number; /** `min` itself is not allowed. */ exclusiveMin: boolean }
    | { kind: "text"; minLength?: number; maxLength?: number }
    | { kind: "list"; item: Field; minItems: number; maxItems?: number }
    | { kind: "group"; fields: Field[] }
    /** Anything this generator cannot draw is edited as JSON. */
    | { kind: "json" }
  );

const optionSchema = z.object({ value: z.string(), label: z.string(), image: z.string().optional() });

/** `powerEverySec` becomes `Power every (s)`. */
export function labelOf(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  const text = words.replace(/ per sec$/, " per second").replace(/ sec$/, " (s)");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const numberOr = (value: unknown): number | undefined =>
  // Zod writes the safe integer range for `.int()`; that is not a limit to show.
  typeof value === "number" && Math.abs(value) < Number.MAX_SAFE_INTEGER ? value : undefined;

function fieldOf(key: string, schema: unknown, required: boolean): Field {
  const node = isObject(schema) ? schema : {};
  const fallback = node.default;
  const base: FieldBase = {
    key,
    label: typeof node.title === "string" ? node.title : labelOf(key),
    optional: !required || fallback !== undefined,
    ...(typeof node.description === "string" ? { hint: node.description } : {}),
    ...(fallback !== undefined ? { fallback } : {}),
    ...(typeof node.unusedWith === "string" ? { unusedWith: node.unusedWith } : {}),
  };
  if (Array.isArray(node.enum) && node.enum.every((option) => typeof option === "string")) {
    // `choice()` names its options; a plain enum only has values.
    const named = z.array(optionSchema).safeParse(node.options);
    return { ...base, kind: "enum", options: named.success ? (named.data as ChoiceOption[]) : node.enum.map((value: string) => ({ value, label: labelOf(value) })) };
  }
  switch (node.type) {
    case "boolean":
      return { ...base, kind: "boolean" };
    case "integer":
    case "number": {
      const exclusiveMin = numberOr(node.exclusiveMinimum);
      const min = numberOr(node.minimum) ?? exclusiveMin;
      const max = numberOr(node.maximum);
      return {
        ...base,
        kind: "number",
        integer: node.type === "integer",
        exclusiveMin: exclusiveMin !== undefined && min === exclusiveMin,
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
      };
    }
    case "string":
      return {
        ...base,
        kind: "text",
        ...(typeof node.minLength === "number" ? { minLength: node.minLength } : {}),
        ...(typeof node.maxLength === "number" ? { maxLength: node.maxLength } : {}),
      };
    case "array": {
      if (!isObject(node.items)) return { ...base, kind: "json" };
      const item = fieldOf("item", node.items, true);
      if (item.kind === "json" || item.kind === "list") return { ...base, kind: "json" };
      return {
        ...base,
        kind: "list",
        item,
        minItems: typeof node.minItems === "number" ? node.minItems : 0,
        ...(typeof node.maxItems === "number" ? { maxItems: node.maxItems } : {}),
      };
    }
    case "object":
      return isObject(node.properties) ? { ...base, kind: "group", fields: propertiesOf(node) } : { ...base, kind: "json" };
    default:
      return { ...base, kind: "json" };
  }
}

function propertiesOf(node: JsonObject): Field[] {
  const required = new Set(Array.isArray(node.required) ? node.required : []);
  return Object.entries(isObject(node.properties) ? node.properties : {}).map(([key, schema]) => fieldOf(key, schema, required.has(key)));
}

/** Form fields of a params schema. New parameters appear without Studio changes. */
export function fieldsOf(schema: z.ZodType): Field[] {
  return propertiesOf(z.toJSONSchema(schema, { io: "input", unrepresentable: "any", reused: "inline" }) as JsonObject);
}

/** A starting value for a new list item. */
export function blankOf(field: Field): unknown {
  if (field.fallback !== undefined) return field.fallback;
  switch (field.kind) {
    case "boolean":
      return false;
    case "enum":
      return field.options[0]?.value;
    case "number": {
      const min = field.min ?? 0;
      return field.exclusiveMin ? min + 1 : min;
    }
    case "text":
      return "x".repeat(field.minLength ?? 0);
    case "list":
      return Array.from({ length: field.minItems }, () => blankOf(field.item));
    case "group":
      return Object.fromEntries(field.fields.filter((entry) => !entry.optional).map((entry) => [entry.key, blankOf(entry)]));
    case "json":
      return null;
  }
}

/** The next entry of a list: an option not taken yet, else a copy of the last one, which is always valid. */
export function nextItem({ item }: Extract<Field, { kind: "list" }>, entries: readonly unknown[]): unknown {
  const unused = item.kind === "enum" ? item.options.find(({ value }) => !entries.includes(value))?.value : undefined;
  return unused ?? (entries.length > 0 ? structuredClone(entries.at(-1)) : blankOf(item));
}

/** Slider or stepper increment that suits the size of a value. */
export function stepOf(field: Extract<Field, { kind: "number" }>): number {
  if (field.integer) return 1;
  const size = field.max !== undefined ? field.max - (field.min ?? 0) : Math.abs(typeof field.fallback === "number" ? field.fallback : 1);
  if (size >= 100) return 5;
  return size > 10 ? 0.5 : size > 2 ? 0.1 : 0.01;
}
