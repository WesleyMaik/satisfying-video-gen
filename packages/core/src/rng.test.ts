import assert from "node:assert/strict";
import test from "node:test";
import { createRng, hashSeed } from "./rng.js";

test("same seed produces the same sequence", () => {
  const a = createRng("owl-42");
  const b = createRng("owl-42");
  assert.deepEqual(
    Array.from({ length: 5 }, () => a.next()),
    Array.from({ length: 5 }, () => b.next()),
  );
});

test("hashSeed is stable and unsigned", () => {
  assert.equal(hashSeed("owl-42"), hashSeed("owl-42"));
  assert.ok(hashSeed("owl-42") >= 0);
});
