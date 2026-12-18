import assert from "node:assert/strict";
import test from "node:test";
import { renderEventAudio, TRUE_PEAK_CEILING } from "./synth.js";
import { encodeWav } from "./wav.js";
import type { AudioProfile } from "./profile.js";

const profile: AudioProfile = {
  id: "test",
  scaleRootHz: 440,
  scaleSemitones: [0, 2, 4, 7, 9],
  masterGain: 0.9,
  ambience: { chordSemitones: [-12, -5, 0], gain: 0.03, waveform: "sine" },
  sfx: {
    convert: { waveform: "sine", baseHz: 440, decaySec: 0.18, gain: 0.4, pitchBend: 1.2 },
    eliminateFaction: { waveform: "sawtooth", baseHz: 220, decaySec: 0.5, gain: 0.3, pitchBend: 0.5 },
    milestone: { waveform: "triangle", baseHz: 660, decaySec: 0.3, gain: 0.3, pitchBend: 1 },
    victory: { waveform: "triangle", baseHz: 880, decaySec: 0.6, gain: 0.4, pitchBend: 1 },
  },
};

test("renders bounded samples and a valid WAV header", () => {
  const samples = renderEventAudio(
    [
      { timeSec: 0.1, type: "convert", intensity: 0.5 },
      { timeSec: 0.5, type: "victory", intensity: 1 },
    ],
    2,
    profile,
  );
  assert.ok(
    samples.every((sample) => Math.abs(sample) <= TRUE_PEAK_CEILING + 0.01),
    "master must respect the true-peak ceiling so AAC previews do not clip",
  );
  const wav = encodeWav(samples);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
});
