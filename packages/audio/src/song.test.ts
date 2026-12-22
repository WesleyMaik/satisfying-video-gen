import { createRng } from "@sve/core";
import { audioSchema, songSchema } from "@sve/skins";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE_RATE, StereoMix } from "./dsp";
import { writeMusic } from "./music";
import { analyzeSong, cutSong } from "./song";
import { writeSong } from "./song-bed";
import { SoundBank } from "./sounds";

const bank = new SoundBank();
/** A strummed tune with uneven gaps, and the instant of each note. */
function tune(seconds: number): { samples: Float32Array; times: number[] } {
  const rng = createRng("tune");
  const mix = new StereoMix(seconds);
  const times: number[] = [];
  for (let at = 0.5; at < seconds - 1; at += rng.range(0.35, 0.9)) {
    times.push(at);
    mix.add(bank.get("kalimba", 57 + 12 * rng.int(0, 1) + ([0, 3, 5, 7, 10][rng.int(0, 4)] ?? 0)), at, 0.4);
  }
  return { samples: mix.left, times };
}

test("the notes of a song without drums or tempo are found where they are", () => {
  const { samples, times } = tune(20);
  const { onsets } = analyzeSong(samples);
  for (const time of times) assert.ok(onsets.some(({ timeSec }) => Math.abs(timeSec - time) < 0.02), `missed ${time}`);
  assert.ok(onsets.length <= times.length + 2);
});

test("tempo and key are heard in a full arrangement", () => {
  const mix = new StereoMix(24);
  writeMusic(mix, audioSchema.parse({ music: "marimba", bpm: 100, root: 60 }), [{ fromSec: 0, toSec: 24, intensity: 0.9 }], bank);
  const { bpm, root } = analyzeSong(mix.left);
  assert.ok(Math.abs(bpm - 100) < 1, `${bpm}`);
  assert.equal(root, 60);
});

test("a short song repeats with its notes, spaced for the eye", () => {
  const { samples } = tune(14);
  const song = songSchema.parse(cutSong("tune", analyzeSong(samples)));
  const loop = song.loopSec ?? 0;
  assert.ok(loop > 8 && loop <= 14);
  assert.ok((song.notes.at(-1)?.[0] ?? 0) > 40);
  song.notes.forEach(([timeSec], i) => assert.ok(i === 0 || timeSec - (song.notes[i - 1]?.[0] ?? 0) >= 0.2));
});

test("silence and a bare tone still give a valid cut", () => {
  for (const samples of [new Float32Array(SAMPLE_RATE * 8), new Float32Array(SAMPLE_RATE * 8).map((_, i) => Math.sin(i / 20) * 0.3)]) {
    songSchema.parse(cutSong("quiet", analyzeSong(samples)));
  }
});

test("the song starts with the simulation and its climax opens the video", () => {
  const ramp = new Float32Array(SAMPLE_RATE * 40).map((_, i) => 0.2 + (0.6 * i) / (SAMPLE_RATE * 40));
  const mix = new StereoMix(30);
  writeSong(mix, { left: ramp, right: ramp }, { id: "ramp", fromSec: 5, notes: [] }, { startSec: 3, hookSec: 2, victorySec: 25 });
  // The level is a clock here: equal levels are equal instants of the song.
  const at = (sec: number): number => mix.left[Math.round(sec * SAMPLE_RATE)] ?? 0;
  assert.equal(at(2.5), 0);
  assert.ok(Math.abs(at(1) / at(24) - 1) < 1e-3);
  assert.ok(Math.abs(at(13) / at(3.5) - (ramp[15 * SAMPLE_RATE] ?? 0) / (ramp[5.5 * SAMPLE_RATE] ?? 1)) < 1e-3);
});
