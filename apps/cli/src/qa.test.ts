import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveryProblems } from "./qa";

const good = { durationSec: 34, width: 1080, height: 1920, fps: 60, loudness: { lufs: -14.2, truePeakDb: -1.6 } };

test("accepts a finished vertical video", () => {
  assert.deepEqual(deliveryProblems(good), []);
});

test("blocks silent, clipped, long or horizontal files", () => {
  assert.equal(deliveryProblems({ ...good, loudness: null }).length, 1);
  assert.equal(deliveryProblems({ ...good, loudness: { lufs: -14, truePeakDb: 0.4 } }).length, 1);
  assert.equal(deliveryProblems({ ...good, durationSec: 75 }).length, 1);
  assert.equal(deliveryProblems({ ...good, width: 1920, height: 1080 }).length, 1);
});
