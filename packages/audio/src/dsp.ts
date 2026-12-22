import { createRng } from "@sve/core";

/** Sample rate of every buffer in the package. */
export const SAMPLE_RATE = 48_000;

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** White noise in [-1, 1), reproducible per seed. */
export function createNoise(seed: number): () => number {
  const rng = createRng(seed);
  return () => rng.next() * 2 - 1;
}

/** Renders `seconds` of mono audio from a per-sample function. */
export function render(seconds: number, sampleAt: (t: number, index: number) => number): Float32Array {
  const samples = new Float32Array(Math.max(1, Math.round(seconds * SAMPLE_RATE)));
  for (let i = 0; i < samples.length; i += 1) samples[i] = sampleAt(i / SAMPLE_RATE, i);
  return samples;
}

export type Wave = "sine" | "triangle" | "saw" | "square" | "pulse";

/** Corrects the step of a naive waveform so high notes do not alias. */
function polyBlep(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

/** Phase-accumulating oscillator; the frequency may change every sample. */
export function createOscillator(wave: Wave, startPhase = 0): (hz: number) => number {
  let phase = startPhase;
  const width = wave === "pulse" ? 0.25 : 0.5;
  return (hz) => {
    const step = Math.min(0.49, hz / SAMPLE_RATE);
    phase = (phase + step) % 1;
    switch (wave) {
      case "sine":
        return Math.sin(phase * Math.PI * 2);
      case "triangle":
        return 1 - 4 * Math.abs(phase - 0.5);
      case "saw":
        return 2 * phase - 1 - polyBlep(phase, step);
      default:
        return (phase < width ? 1 : -1) + polyBlep(phase, step) - polyBlep((phase + 1 - width) % 1, step);
    }
  };
}

/** One-pole low-pass whose cutoff may change every sample. */
export function createLowpass(): (input: number, cutoffHz: number) => number {
  let state = 0;
  return (input, cutoffHz) => {
    state += (1 - Math.exp((-2 * Math.PI * cutoffHz) / SAMPLE_RATE)) * (input - state);
    return state;
  };
}

/** Resonant band-pass (state-variable filter). */
export function createBandpass(q: number): (input: number, centerHz: number) => number {
  let low = 0;
  let band = 0;
  return (input, centerHz) => {
    const f = 2 * Math.sin((Math.PI * Math.min(centerHz, SAMPLE_RATE / 7)) / SAMPLE_RATE);
    const high = input - low - band / q;
    band += f * high;
    low += f * band;
    return band;
  };
}

/** Percussive envelope: linear attack, exponential decay. */
export const pluckEnvelope = (t: number, attackSec: number, decaySec: number): number =>
  Math.min(1, t / attackSec) * Math.exp(-t / decaySec);

/** Stereo accumulation buffer. */
export class StereoMix {
  readonly left: Float32Array;
  readonly right: Float32Array;

  constructor(durationSec: number) {
    const length = Math.ceil(durationSec * SAMPLE_RATE);
    this.left = new Float32Array(length);
    this.right = new Float32Array(length);
  }

  get length(): number {
    return this.left.length;
  }

  /** Adds a mono sample; `pan` runs from -1 (left) to 1 (right). */
  add(samples: Float32Array, atSec: number, gain: number, pan = 0): void {
    const start = Math.round(atSec * SAMPLE_RATE);
    const angle = ((pan + 1) * Math.PI) / 4;
    const leftGain = Math.cos(angle) * Math.SQRT2 * gain;
    const rightGain = Math.sin(angle) * Math.SQRT2 * gain;
    const end = Math.min(samples.length, this.length - start);
    for (let i = Math.max(0, -start); i < end; i += 1) {
      const value = samples[i] ?? 0;
      this.left[start + i] = (this.left[start + i] ?? 0) + value * leftGain;
      this.right[start + i] = (this.right[start + i] ?? 0) + value * rightGain;
    }
  }
}
