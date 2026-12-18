import assert from "node:assert/strict";
import test from "node:test";
import { deterministicSinCos } from "./math.js";

test("deterministic trig matches Math trig within rendering tolerance", () => {
  for (let i = 0; i <= 64; i += 1) {
    const angle = (i / 64) * Math.PI * 2;
    const { sin, cos } = deterministicSinCos(angle);
    assert.ok(Math.abs(sin - Math.sin(angle)) < 1e-7);
    assert.ok(Math.abs(cos - Math.cos(angle)) < 1e-7);
  }
});
