import assert from "node:assert/strict";
import test from "node:test";
import { MERGE_TIERS, simulateMerge } from "./merge.js";
import { simulateOrb } from "./orb.js";
import { simulateTerritory } from "./territory.js";

test("merge ladder is deterministic and climbs tiers", () => {
  const first = simulateMerge({}, "merge-test-11", false);
  const second = simulateMerge({}, "merge-test-11", false);
  assert.equal(first.stats.merges, second.stats.merges);
  assert.equal(first.stats.maxTier, second.stats.maxTier);
  assert.ok(first.stats.merges > 30);
  assert.ok(first.stats.maxTier >= 4);
  assert.ok(first.stats.maxTier < MERGE_TIERS.length);
  assert.ok(Math.abs(first.durationSec - 60) < 0.1);
});

test("orb arena eliminates down to a winner", () => {
  const result = simulateOrb({}, "orb-test-0", false);
  assert.equal(result.stats.eliminations, 7);
  assert.notEqual(result.winnerIndex, null);
  assert.ok(result.durationSec > 45 && result.durationSec < 70);
  assert.ok((result.stats.firstEliminationSec ?? 0) > 15);
});

test("territory percents sum to 100 and power-ups appear", () => {
  const result = simulateTerritory({}, "territory-test-3", false);
  const [a, b] = result.stats.finalPercents;
  assert.ok(Math.abs(a + b - 100) < 0.001);
  assert.ok(result.stats.powerUpsCollected >= 2);
  assert.ok(Math.abs(result.durationSec - 60) < 0.1);
});
