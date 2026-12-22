import type { SimEvent } from "@sve/core";
import { audioSchema } from "@sve/skins";
import assert from "node:assert/strict";
import { test } from "node:test";
import { measureLufs, renderSoundtrack, SOUND_IDS, SoundBank, TARGET_LUFS } from "./index";

const events: SimEvent[] = [
  ...Array.from({ length: 40 }, (_, i): SimEvent => ({ timeSec: 0.2 + i * 0.12, type: "bounce", x: i * 27, intensity: 0.6 })),
  { timeSec: 6, type: "victory", intensity: 1 },
];
const render = (music: string) =>
  renderSoundtrack({
    events,
    cues: [{ type: "tension", fromSec: 2.5, toSec: 4.6 }],
    durationSec: 8,
    identity: audioSchema.parse({ music }),
  });

test("every music bed reaches the loudness target below the peak ceiling", () => {
  for (const music of ["arcade", "phonk", "marimba", "suspense", "none"]) {
    const mix = render(music);
    const peak = Math.max(...[mix.left, mix.right].map((channel) => channel.reduce((max, value) => Math.max(max, Math.abs(value)), 0)));
    assert.ok(peak > 0.1 && peak < 0.79, `${music} peak ${peak}`);
    assert.ok(Math.abs(measureLufs(mix) - TARGET_LUFS) < 1.5, `${music} at ${measureLufs(mix)} LUFS`);
  }
});

test("the soundtrack is reproducible", () => {
  assert.deepEqual(render("arcade").left, render("arcade").left);
});

test("each ladder step speaks with its own voice, and an empty one keeps the merge sound", () => {
  const merge = (actor: number, voices: (string | null)[], sound = "chime") =>
    renderSoundtrack({
      events: [{ timeSec: 0.5, type: "merge", actor, intensity: 1 }],
      cues: [],
      durationSec: 2,
      identity: audioSchema.parse({ music: "none", sounds: { merge: sound }, voices }),
    }).left;
  const voices = [null, null, "airhorn"];
  assert.deepEqual(merge(2, voices), merge(2, [], "airhorn"));
  assert.deepEqual(merge(1, voices), merge(1, []));
  assert.notDeepEqual(merge(2, voices), merge(2, []));
});

test("a pitch shifts one ladder step, for built-ins and recordings alike", () => {
  const recording = new Map([["mine", Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 20))]]);
  const bank = new SoundBank(recording);
  assert.equal(bank.get("mine", 60, -12).length, 9600);
  assert.equal(bank.get("mine", 60, 12).length, 2400);
  const merge = (actor: number, pitches: number[]) =>
    renderSoundtrack({
      events: [{ timeSec: 0.5, type: "merge", actor, intensity: 1 }],
      cues: [],
      durationSec: 2,
      identity: audioSchema.parse({ music: "none", pitches }),
    }).left;
  assert.notDeepEqual(merge(1, [0, -5]), merge(1, []));
  assert.deepEqual(merge(2, [0, -5]), merge(2, []));
});

test("every built-in sound is finite and audible", () => {
  const bank = new SoundBank();
  for (const id of SOUND_IDS) {
    assert.ok(bank.get(id, 72).every(Number.isFinite), id);
  }
});

test("an unknown sound names the way to add it", () => {
  assert.throws(() => new SoundBank().get("nope"), /assets\/uploads\/sfx\/nope\.wav/);
});
