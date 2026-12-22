import assert from "node:assert/strict";
import { test } from "node:test";
import { formatJson } from "./format-json";

test("small values stay on one line and the content survives", () => {
  const skin = { id: "a", factions: [{ id: "x", color: "#ffffff", sprite: { kind: "ball" } }], theme: { background: ["#000000", "#111111"] }, empty: {}, gone: undefined };
  const text = formatJson(skin);
  assert.match(text, /^ {2}"theme": \{"background": \["#000000", "#111111"\]\},$/m);
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(skin)));
  assert.ok(text.endsWith("}\n"));
});

test("long lists break into one entry per line", () => {
  const lines = formatJson({ list: Array.from({ length: 6 }, (_, index) => ({ label: `entry number ${index}` })) }).split("\n");
  assert.equal(lines.filter((line) => line.includes("entry number")).length, 6);
});
