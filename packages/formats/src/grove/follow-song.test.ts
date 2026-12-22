import { vectorLength } from "@sve/core";
import { parseSkin } from "@sve/skins";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { getFormat } from "../registry";
import { dressSkin, videoSpecSchema } from "../spec";
import { groveParamsSchema, simulateGrove } from "./simulate";
import { JOINT_REACH, REACH } from "./swing";

const base = parseSkin(JSON.parse(readFileSync(join(import.meta.dirname, "../../../../skins/green-island.json"), "utf8")), "green-island");
/** Uneven on purpose: no pendulum swings like this. */
const notes = Array.from({ length: 70 }, (_, i): [number, number] => [0.7 + i * 0.55 + (i % 3) * 0.09, 60 + (i % 12)]);
const spec = videoSpecSchema.parse({ id: "x", format: "grove", skin: "green-island", seed: "grove-3", audio: { song: { id: "tune", notes } } });
const skin = dressSkin(base, spec);
const run = simulateGrove(groveParamsSchema.parse({}), spec.seed, skin);

test("the pendulum pops one pod on every note", () => {
  const hits = run.events.filter(({ type }) => type === "note");
  assert.equal(hits.length, 62);
  hits.forEach((hit, i) => {
    assert.ok(Math.abs(hit.timeSec - (notes[i]?.[0] ?? 0)) < 0.003);
    assert.equal(hit.midi, notes[i]?.[1]);
  });
});

test("the arm really touches each pod at its note and never before", () => {
  for (const pod of run.pods) {
    const room = (sec: number): number =>
      Math.min(vectorLength(run.arm.sample(sec, 2) - pod.x, run.arm.sample(sec, 3) - pod.y) - REACH, vectorLength(run.arm.sample(sec, 0) - pod.x, run.arm.sample(sec, 1) - pod.y) - JOINT_REACH);
    assert.ok(Math.abs(room(pod.hitSec)) < 1.5, `${room(pod.hitSec)}`);
    for (let sec = pod.fromSec; sec < pod.hitSec - 0.01; sec += 1 / 120) assert.ok(room(sec) > -0.5);
  }
});

test("the edit keeps the speed of the song", () => {
  const { timeline } = getFormat("grove").open(spec, skin);
  const start = timeline.videoTimeOf(0);
  for (const [timeSec] of notes.slice(0, 62)) assert.ok(Math.abs(timeline.videoTimeOf(timeSec) - start - timeSec) < 1e-6);
});
