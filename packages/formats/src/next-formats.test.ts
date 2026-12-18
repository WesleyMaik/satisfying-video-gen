import assert from "node:assert/strict";
import test from "node:test";
import { MERGE_TIERS, simulateMerge } from "./merge.js";
import { simulateOrb } from "./orb.js";
import { simulateTerritory } from "./territory.js";

test("merge ladder is deterministic and climbs tiers", () => {
  const first = simulateMerge({}, "merge-elemental-neon-32", false);
  const second = simulateMerge({}, "merge-elemental-neon-32", false);
  assert.equal(first.stats.merges, second.stats.merges);
  assert.equal(first.stats.maxTier, second.stats.maxTier);
  assert.ok(first.stats.merges > 30);
  assert.ok(first.stats.maxTier >= 4);
  assert.ok(first.stats.maxTier < MERGE_TIERS.length);
  assert.ok(first.durationSec > 45 && first.durationSec <= 60);
});

test("orb arena eliminates down to a winner", () => {
  const result = simulateOrb({}, "orb-world-leaders-9", false);
  assert.equal(result.stats.eliminations, 7);
  assert.notEqual(result.winnerIndex, null);
  assert.ok(result.durationSec > 40 && result.durationSec < 70);
  assert.ok((result.stats.firstEliminationSec ?? 0) > 12);
});

test("territory percents sum to 100 and power-ups appear", () => {
  const result = simulateTerritory({}, "territory-test-3", false);
  const [a, b] = result.stats.finalPercents;
  assert.ok(Math.abs(a + b - 100) < 0.001);
  assert.ok(result.stats.powerUpsCollected >= 2);
  assert.ok(Math.abs(result.durationSec - 60) < 0.1);
});

import { simulateDice } from "./dice.js";
import { simulateExponential } from "./exponential.js";
import { simulateFlag } from "./flag.js";
import { simulateMaze } from "./maze.js";
import { simulateSprings } from "./springs.js";

test("springs escalates laps and springs", () => {
  const result = simulateSprings({}, "springs-test-0", false);
  assert.ok(result.stats.laps >= 8);
  assert.ok(result.stats.springs > 20);
  assert.equal(result.durationSec, 60);
});

test("flag percents sum to 100", () => {
  const result = simulateFlag({}, "flag-test-0", false);
  const total = result.stats.percents.reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 100) < 0.01);
  assert.equal(result.stats.particles, 600);
});

test("dice puzzle has three coordinates", () => {
  const result = simulateDice({}, "dice-test-0", false);
  assert.equal(result.stats.coordinates.length, 3);
  assert.ok(result.events.some((event) => event.label?.startsWith("IT WAS")));
});

test("exponential race overtakes orange", () => {
  const result = simulateExponential({}, "exponential-test-0", false);
  assert.ok(result.stats.overtakeFloor >= 4);
  assert.equal(result.stats.finalRed, 10_000_000);
});

test("maze hunter eliminates runners", () => {
  const result = simulateMaze({}, "maze-meme-arena-12", false);
  assert.ok(result.stats.eliminations >= 8);
  assert.ok(result.durationSec > 35);
});

import { simulateMathRace } from "./mathrace.js";

test("math race slowest lane wins late", () => {
  const result = simulateMathRace({}, "mathrace-test-6", false);
  assert.equal(result.winnerIndex, 2);
  assert.ok((result.stats.overtakeSec ?? 0) > 38);
  assert.ok((result.stats.finalCounts[2] ?? 0) > 1_000_000);
});
