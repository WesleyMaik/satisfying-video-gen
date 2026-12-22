import assert from "node:assert/strict";
import test from "node:test";
import { buildTimeline } from "./timeline";

const origin = () => ({ x: 0, y: 0 });

test("without beats, video time equals simulation time", () => {
  const timeline = buildTimeline(10, { beats: [] });
  assert.ok(Math.abs(timeline.durationSec - 10) < 0.01);
  assert.ok(Math.abs(timeline.locate(4).simSec - 4) < 0.01);
});

test("slow motion and freezes lengthen the video and keep both mappings inverse", () => {
  const timeline = buildTimeline(10, {
    beats: [{ fromSec: 4, toSec: 6, speed: 0.25, freezeSec: 0.8, freezeAtSec: 5 }],
  });
  assert.ok(timeline.durationSec > 14);
  for (const simSec of [1, 4.5, 5.6, 9]) {
    assert.ok(Math.abs(timeline.locate(timeline.videoTimeOf(simSec)).simSec - simSec) < 0.02, `sim ${simSec}`);
  }
  const frozenAt = timeline.videoTimeOf(4.99);
  const before = timeline.locate(frozenAt + 0.2).simSec;
  const after = timeline.locate(frozenAt + 0.6).simSec;
  assert.ok(Math.abs(before - after) < 0.01);
});

test("cold open shows the climax first, then rewinds to the start", () => {
  const caption = { text: "x" };
  const timeline = buildTimeline(10, {
    beats: [],
    coldOpen: { atSec: 8, holdSec: 2, zoom: 2, focus: origin, caption, rewindCaption: caption },
  });
  assert.equal(timeline.locate(0).phase, "coldOpen");
  assert.ok(timeline.locate(0).simSec >= 8);
  assert.equal(timeline.locate(2.5).phase, "rewind");
  assert.equal(timeline.locate(timeline.mainStartSec).phase, "main");
  assert.ok(timeline.locate(timeline.mainStartSec).simSec < 0.01);
});
