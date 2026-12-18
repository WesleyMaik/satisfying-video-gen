import type { SimEvent } from "@sve/core";
import type { AudioProfile, SfxRecipe, Waveform } from "./profile.js";

/** Sample rate of rendered audio stems. */
export const SAMPLE_RATE = 44_100;

/**
 * Minimum gap between conversion pops. Hundreds of collisions must read as a
 * satisfying texture, not as clipping noise.
 */
const CONVERT_THROTTLE_SEC = 0.045;

function oscillator(waveform: Waveform, phase: number): number {
  const cycle = phase - Math.floor(phase);
  switch (waveform) {
    case "sine":
      return Math.sin(cycle * Math.PI * 2);
    case "triangle":
      return 2 * Math.abs(2 * cycle - 1) - 1;
    case "square":
      return cycle < 0.5 ? 0.6 : -0.6;
    case "sawtooth":
      return 2 * cycle - 1;
  }
}

function addNote(
  mix: Float32Array,
  startSec: number,
  frequencyHz: number,
  recipe: SfxRecipe,
  gainScale: number,
): void {
  const start = Math.floor(startSec * SAMPLE_RATE);
  const length = Math.floor(recipe.decaySec * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < length && start + i < mix.length; i += 1) {
    const t = i / length;
    const frequency = frequencyHz * (1 + (recipe.pitchBend - 1) * t);
    phase += frequency / SAMPLE_RATE;
    const envelope = Math.exp(-4.5 * t) * Math.min(1, t * 40);
    const harmonic = oscillator(recipe.waveform, phase * 2) * 0.25;
    mix[start + i] =
      (mix[start + i] ?? 0) +
      (oscillator(recipe.waveform, phase) + harmonic) * envelope * recipe.gain * gainScale;
  }
}

function scaleNote(profile: AudioProfile, step: number): number {
  const scale = profile.scaleSemitones;
  const octave = Math.floor(step / scale.length);
  const semitone = (scale[step % scale.length] ?? 0) + octave * 12;
  return profile.scaleRootHz * Math.pow(2, semitone / 12);
}

/**
 * Renders a mono audio stem from simulation events and a skin audio profile.
 *
 * Conversion pops climb the skin scale as conversions accumulate, so a
 * takeover literally sounds like a rising melody. Ambience is a slow pad
 * chord under everything; victory is a short scale arpeggio.
 *
 * @param events - Simulation events in chronological order.
 * @param durationSec - Total stem length, including the victory tail.
 * @param profile - Sound identity supplied by the active skin.
 * @returns Mono samples in roughly [-1, 1], soft-clipped.
 */
export function renderEventAudio(
  events: readonly SimEvent[],
  durationSec: number,
  profile: AudioProfile,
): Float32Array {
  const mix = new Float32Array(Math.ceil(durationSec * SAMPLE_RATE));

  for (const semitone of profile.ambience.chordSemitones) {
    const frequency = profile.scaleRootHz * Math.pow(2, semitone / 12);
    let phase = 0;
    for (let i = 0; i < mix.length; i += 1) {
      const t = i / SAMPLE_RATE;
      phase += frequency / SAMPLE_RATE;
      const fadeIn = Math.min(1, t / 2);
      const fadeOut = Math.min(1, Math.max(0, (durationSec - t) / 2));
      const breathe = 0.85 + 0.15 * Math.sin(t * Math.PI * 0.25);
      mix[i] =
        (mix[i] ?? 0) +
        oscillator(profile.ambience.waveform, phase) *
          profile.ambience.gain *
          fadeIn *
          fadeOut *
          breathe;
    }
  }

  let lastConvertSec = -Infinity;
  let convertStep = 0;
  for (const event of events) {
    switch (event.type) {
      case "convert": {
        if (event.timeSec - lastConvertSec < CONVERT_THROTTLE_SEC) break;
        lastConvertSec = event.timeSec;
        const step = convertStep % (profile.scaleSemitones.length * 2);
        convertStep += 1;
        addNote(mix, event.timeSec, scaleNote(profile, step), profile.sfx.convert, 0.5 + event.intensity * 0.5);
        break;
      }
      case "eliminate-faction":
        addNote(mix, event.timeSec, profile.sfx.eliminateFaction.baseHz, profile.sfx.eliminateFaction, 1);
        break;
      case "milestone":
      case "power-up":
      case "merge":
        addNote(mix, event.timeSec, scaleNote(profile, 4), profile.sfx.milestone, 0.8);
        break;
      case "victory":
        for (let i = 0; i < 5; i += 1) {
          addNote(mix, event.timeSec + i * 0.13, scaleNote(profile, i + 2), profile.sfx.victory, 1);
        }
        break;
    }
  }

  let peak = 0;
  for (let i = 0; i < mix.length; i += 1) {
    mix[i] = Math.tanh((mix[i] ?? 0) * profile.masterGain);
    peak = Math.max(peak, Math.abs(mix[i] ?? 0));
  }
  if (peak > 0) {
    const normalize = 0.89 / peak;
    for (let i = 0; i < mix.length; i += 1) {
      mix[i] = (mix[i] ?? 0) * normalize;
    }
  }
  return mix;
}
