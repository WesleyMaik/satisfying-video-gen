import assert from "node:assert/strict";
import { test } from "node:test";
import { sameJson, setPath } from "./json";

test("an edit touches only its own key and keeps key order", () => {
  const spec = { id: "a", params: { speed: 1 }, seed: "s" };
  const next = setPath(spec, ["params", "speed"], 2);
  assert.equal(JSON.stringify(next), '{"id":"a","params":{"speed":2},"seed":"s"}');
  assert.equal(spec.params.speed, 1);
});

test("removing the last override removes its container", () => {
  assert.deepEqual(setPath({ id: "a", copy: { title: "x" } }, ["copy", "title"], undefined), { id: "a" });
  assert.deepEqual(setPath({ list: ["a", "b"] }, ["list", 0], undefined), { list: ["b"] });
});

test("missing containers are created", () => {
  assert.deepEqual(setPath({ id: "a" }, ["audio", "memes", "hook"], "bonk"), { id: "a", audio: { memes: { hook: "bonk" } } });
});

test("comparison ignores key order but not values", () => {
  assert.ok(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(!sameJson({ a: 1 }, { a: 1, b: undefined }));
});
