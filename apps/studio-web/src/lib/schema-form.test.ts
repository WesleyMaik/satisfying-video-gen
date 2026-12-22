import { FORMATS, getFormat } from "@sve/formats";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { blankOf, fieldsOf, labelOf, nextItem } from "./schema-form";

test("a parameter added to a schema becomes a control by itself", () => {
  const before = z.object({ speed: z.number().positive().default(200) });
  const after = before.extend({ wobble: z.number().min(0).max(1).default(0.5), style: z.enum(["a", "b"]).optional() });
  assert.deepEqual(fieldsOf(before).map(({ key }) => key), ["speed"]);
  const [, wobble, style] = fieldsOf(after);
  assert.deepEqual(wobble, { key: "wobble", label: "Wobble", optional: true, fallback: 0.5, kind: "number", integer: false, exclusiveMin: false, min: 0, max: 1 });
  assert.deepEqual(style, { key: "style", label: "Style", optional: true, kind: "enum", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] });
});

test("integers have no made-up limits and positive numbers exclude zero", () => {
  const [count, size] = fieldsOf(z.object({ count: z.number().int(), size: z.number().positive() }));
  assert.deepEqual(count, { key: "count", label: "Count", optional: false, kind: "number", integer: true, exclusiveMin: false });
  assert.deepEqual(size, { key: "size", label: "Size", optional: false, kind: "number", integer: false, exclusiveMin: true, min: 0 });
});

test("lists of objects keep their limits and nested fields", () => {
  const lanes = fieldsOf(getFormat("mathrace").paramsSchema).find(({ key }) => key === "lanes");
  assert.ok(lanes?.kind === "list" && lanes.item.kind === "group");
  assert.equal(lanes.minItems, 2);
  assert.ok(lanes.item.fields.some(({ key, kind }) => key === "label" && kind === "text"));
  assert.ok(Array.isArray(lanes.fallback));
});

test("a choice brings names and pictures, and new entries never repeat one", () => {
  const fields = fieldsOf(getFormat("flag").paramsSchema);
  const flags = fields.find(({ key }) => key === "flags");
  assert.ok(flags?.kind === "list" && flags.item.kind === "enum");
  assert.deepEqual(flags.item.options.find(({ value }) => value === "br"), { value: "br", label: "Brazil", image: "flags/br.svg" });
  const [first, second] = flags.item.options;
  assert.equal(nextItem(flags, []), first?.value);
  assert.equal(nextItem(flags, [first?.value]), second?.value);
  assert.equal(fields.find(({ key }) => key === "rounds")?.unusedWith, "flags");
});

test("shapes without a control fall back to JSON instead of disappearing", () => {
  const fields = fieldsOf(z.object({ either: z.union([z.string(), z.number()]), table: z.record(z.string(), z.number()), grid: z.array(z.array(z.number())) }));
  assert.deepEqual(fields.map(({ kind }) => kind), ["json", "json", "json"]);
});

test("a blank list item is accepted by its own schema", () => {
  const item = z.object({ label: z.string().min(1), size: z.number().positive(), note: z.string().optional() });
  const [list] = fieldsOf(z.object({ rows: z.array(item) }));
  assert.ok(list?.kind === "list");
  assert.ok(item.safeParse(blankOf(list.item)).success);
});

test("labels read as words", () => {
  assert.equal(labelOf("powerEverySec"), "Power every (s)");
  assert.equal(labelOf("hitsPerSec"), "Hits per second");
});

for (const format of FORMATS) {
  test(`every ${format.id} parameter has a drawn control`, () => {
    const fields = fieldsOf(format.paramsSchema);
    assert.ok(fields.length > 0);
    assert.deepEqual(fields.filter(({ kind }) => kind === "json"), []);
    // A key turned into words is a last resort; a real name comes from the schema.
    assert.deepEqual(Object.values(format.paramsSchema instanceof z.ZodObject ? format.paramsSchema.shape : {}).filter((field) => !(field as z.ZodType).meta()?.title), []);
  });
}
