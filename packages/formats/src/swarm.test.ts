import assert from "node:assert/strict";
import test from "node:test";
import { createBuiltinSkinRegistry } from "./builtin-skins.js";
import { mineSwarmSeeds, simulateSwarm } from "./swarm.js";

test("builtin skins validate and include rights-review templates", () => {
  const skins = createBuiltinSkinRegistry().list();
  assert.equal(skins.length, 4);
  assert.ok(skins.some((skin) => skin.id === "world-leaders" && skin.requiresRightsReview));
  assert.ok(skins.every((skin) => skin.audio.sfx.convert.gain > 0));
});

test("swarm simulation is deterministic per seed", () => {
  const a = simulateSwarm({ agentsPerFaction: 20 }, "determinism", false);
  const b = simulateSwarm({ agentsPerFaction: 20 }, "determinism", false);
  assert.equal(a.durationSec, b.durationSec);
  assert.deepEqual(a.stats.finalCounts, b.stats.finalCounts);
  assert.equal(a.events.length, b.events.length);
});

test("seed mining returns ranked candidates", () => {
  const mined = mineSwarmSeeds({ agentsPerFaction: 15 }, "mine-test", 5);
  assert.equal(mined.length, 5);
  assert.ok((mined[0]?.score ?? -Infinity) >= (mined[4]?.score ?? Infinity));
});
