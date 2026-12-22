import { lerp } from "@sve/core";
import { createBandpass, createLowpass, createNoise, createOscillator, midiToHz, pluckEnvelope, render, type Wave } from "./dsp";

/** Renders one hit of a sound at a pitch; unpitched sounds ignore it. */
type Voice = (midi: number) => Float32Array;

const TAU = Math.PI * 2;
const noiseOf = (seed: number) => createNoise(seed);

/** Sum of decaying partials: the basis of mallets, bells and glass. */
function modal(midi: number, seconds: number, partials: ReadonlyArray<readonly [ratio: number, gain: number, decaySec: number]>, click = 0): Float32Array {
  const hz = midiToHz(midi);
  const noise = noiseOf(11);
  return render(seconds, (t) => {
    let value = click * noise() * Math.exp(-t * 900);
    for (const [ratio, gain, decay] of partials) {
      if (hz * ratio < 18_000) value += gain * Math.sin(TAU * hz * ratio * t) * pluckEnvelope(t, 0.0015, decay);
    }
    return value * Math.min(1, (seconds - t) * 60);
  });
}

function sweep(seconds: number, fromHz: number, toHz: number, wave: Wave, decaySec: number): Float32Array {
  const oscillator = createOscillator(wave);
  return render(seconds, (t) => oscillator(fromHz * (toHz / fromHz) ** Math.min(1, t / seconds)) * pluckEnvelope(t, 0.002, decaySec));
}

/** Filtered noise burst with a moving center frequency. */
function gust(seconds: number, seed: number, centerAt: (t: number) => number, gainAt: (t: number) => number, q = 1.4): Float32Array {
  const noise = noiseOf(seed);
  const filter = createBandpass(q);
  return render(seconds, (t) => filter(noise(), centerAt(t)) * gainAt(t));
}

function mixDown(...layers: ReadonlyArray<readonly [samples: Float32Array, gain: number, atSec?: number]>): Float32Array {
  const offsets = layers.map(([, , at]) => Math.round((at ?? 0) * 48_000));
  const output = new Float32Array(Math.max(...layers.map(([samples], i) => samples.length + (offsets[i] ?? 0))));
  layers.forEach(([samples, gain], layer) => {
    const offset = offsets[layer] ?? 0;
    for (let i = 0; i < samples.length; i += 1) output[offset + i] = (output[offset + i] ?? 0) + (samples[i] ?? 0) * gain;
  });
  return output;
}

/** Detuned saw stack, for horns and fanfares. */
function brass(midi: number, seconds: number, bendAt: (t: number) => number = () => 1, cutoffHz = 2600): Float32Array {
  const voices = [0.994, 1, 1.006].map((detune, i) => ({ detune, next: createOscillator("saw", i * 0.31) }));
  const filter = createLowpass();
  const hz = midiToHz(midi);
  return render(seconds, (t) => {
    const vibrato = 1 + 0.006 * Math.sin(TAU * 5.5 * t) * Math.min(1, t * 3);
    const raw = voices.reduce((sum, voice) => sum + voice.next(hz * voice.detune * vibrato * bendAt(t)), 0) / 3;
    return filter(raw, cutoffHz * Math.min(1, 0.25 + t * 14)) * Math.min(1, t * 45, (seconds - t) * 18);
  });
}

const boom = (): Float32Array =>
  mixDown([sweep(1.5, 118, 34, "sine", 0.55), 1], [gust(0.35, 5, () => 240, (t) => Math.exp(-t * 16), 0.8), 0.7]);

/** Cartoon shout of two vowels, "oh-AH"; lower notes sound like a bigger body. */
function shout(midi: number): Float32Array {
  const hz = midiToHz(midi);
  const body = Math.min(1.25, Math.max(0.72, (hz / 220) ** 0.3));
  const throat = createOscillator("saw");
  const breath = noiseOf(29);
  const vowels = [[480, 880, 2500], [830, 1280, 2750]] as const;
  const formants = [createBandpass(7), createBandpass(9), createBandpass(9)];
  const seconds = 0.62;
  return render(seconds, (t) => {
    const open = Math.min(1, Math.max(0, (t - 0.17) / 0.05));
    const pitch = hz * (t < 0.17 ? 0.84 + t * 0.6 : 1.12 - (t - 0.17) * 0.55) * (1 + 0.02 * Math.sin(TAU * 7 * t));
    const source = throat(pitch) + breath() * 0.14;
    const voiced = formants.reduce((sum, formant, i) => {
      const center = ((vowels[0][i] ?? 0) * (1 - open) + (vowels[1][i] ?? 0) * open) * body;
      return sum + formant(source, center) * ([1, 0.7, 0.32][i] ?? 0);
    }, 0);
    const syllable = t < 0.16 ? Math.min(1, t * 50) * 0.7 : 0.35 + 0.65 * Math.min(1, (t - 0.16) * 25);
    return Math.tanh(voiced * 1.4) * syllable * Math.min(1, (seconds - t) * 7);
  });
}

/**
 * Built-in sounds, all synthesized here, so they carry no third-party rights.
 * A file in `assets/uploads/sfx` with the same id takes precedence.
 */
export const SOUNDS = {
  shout,
  // Pitched, for events that happen often.
  marimba: (midi) => modal(midi, 0.55, [[1, 0.9, 0.16], [3.93, 0.28, 0.05], [9.2, 0.08, 0.02]], 0.12),
  kalimba: (midi) => modal(midi, 0.9, [[1, 0.8, 0.3], [2.01, 0.12, 0.2], [5.4, 0.16, 0.05]], 0.1),
  bell: (midi) => modal(midi, 1.8, [[1, 0.6, 0.7], [2, 0.3, 0.5], [2.76, 0.22, 0.4], [5.4, 0.14, 0.22]]),
  glass: (midi) => modal(midi + 12, 0.8, [[1, 0.6, 0.22], [2.32, 0.4, 0.14], [4.25, 0.25, 0.08]], 0.25),
  chime: (midi) => mixDown([modal(midi, 1.2, [[1, 0.5, 0.45], [2, 0.3, 0.3], [4, 0.12, 0.14]]), 1], [modal(midi + 7, 1.1, [[1, 0.4, 0.4], [2, 0.2, 0.25]]), 0.8, 0.055], [modal(midi + 12, 1.1, [[1, 0.4, 0.45], [2, 0.2, 0.25]]), 0.8, 0.11]),
  pluck: (midi) => {
    const oscillator = createOscillator("saw");
    const filter = createLowpass();
    const hz = midiToHz(midi);
    return render(0.4, (t) => filter(oscillator(hz), 500 + 6000 * Math.exp(-t * 26)) * pluckEnvelope(t, 0.002, 0.11));
  },
  blip: (midi) => sweep(0.09, midiToHz(midi), midiToHz(midi) * 1.02, "square", 0.035),
  pop: (midi) => mixDown([sweep(0.11, midiToHz(midi) * 0.7, midiToHz(midi) * 1.9, "sine", 0.045), 1], [gust(0.02, 3, () => 3200, (t) => Math.exp(-t * 300)), 0.4]),
  bubble: (midi) => sweep(0.17, midiToHz(midi) * 0.55, midiToHz(midi) * 1.5, "sine", 0.07),
  coin: (midi) => mixDown([sweep(0.08, midiToHz(midi + 12), midiToHz(midi + 12), "pulse", 0.09), 0.5], [sweep(0.4, midiToHz(midi + 17), midiToHz(midi + 17), "pulse", 0.13), 0.5, 0.07]),
  "cowbell-lead": (midi) => {
    const [a, b] = [createOscillator("square"), createOscillator("square")];
    const filter = createBandpass(1.6);
    const hz = midiToHz(midi);
    return render(0.32, (t) => Math.tanh(filter(a(hz) + b(hz * 1.483) * 0.8, hz * 2.1) * 2) * pluckEnvelope(t, 0.001, 0.09));
  },
  string: (midi) => {
    const noise = noiseOf(midi);
    const period = Math.max(2, Math.round(48_000 / midiToHz(midi)));
    const ring = Float32Array.from({ length: period }, noise);
    let cursor = 0;
    return render(0.75, (t) => {
      const current = ring[cursor] ?? 0;
      const next = (cursor + 1) % period;
      ring[cursor] = 0.4975 * (current + (ring[next] ?? 0));
      cursor = next;
      return current * Math.min(1, (0.75 - t) * 20);
    });
  },

  // Unpitched impacts and foley.
  thud: () => mixDown([sweep(0.22, 150, 55, "sine", 0.075), 1], [gust(0.05, 7, () => 900, (t) => Math.exp(-t * 90)), 0.45]),
  clack: () => modal(84, 0.09, [[1, 0.6, 0.014], [2.7, 0.5, 0.009], [4.9, 0.3, 0.006]], 0.5),
  tick: () => modal(96, 0.05, [[1, 0.5, 0.008], [1.9, 0.4, 0.005]], 0.35),
  snap: () => mixDown([gust(0.09, 13, () => 4200, (t) => Math.exp(-t * 70), 2), 1.2], [sweep(0.06, 1500, 380, "triangle", 0.02), 0.6]),
  slash: () => gust(0.24, 17, (t) => 6500 - t * 18_000, (t) => Math.sin(Math.min(1, t / 0.24) * Math.PI) ** 1.5 * 1.6, 2.2),
  splat: () => mixDown([gust(0.2, 19, (t) => 1300 * Math.exp(-t * 9), (t) => Math.exp(-t * 20) * 1.5, 2), 1], [sweep(0.15, 320, 90, "sine", 0.05), 0.8]),
  shatter: () => mixDown([gust(0.3, 23, () => 5200, (t) => Math.exp(-t * 17)), 0.8], ...[91, 95, 98, 103, 107].map((midi, i) => [modal(midi, 0.45, [[1, 0.35, 0.09], [2.4, 0.25, 0.05]]), 0.55, 0.012 + i * 0.027] as const)),
  crunch: () => mixDown([gust(0.16, 29, (t) => 2200 - t * 6000, (t) => Math.exp(-t * 26) * 1.5), 1], [sweep(0.14, 210, 70, "triangle", 0.05), 0.8]),
  zap: () => sweep(0.22, 2400, 170, "saw", 0.08),
  powerup: () => mixDown(...[0, 4, 7, 12, 16].map((step, i) => [sweep(0.16, midiToHz(72 + step), midiToHz(72 + step), "pulse", 0.07), 0.5, i * 0.055] as const)),
  whoosh: () => gust(0.62, 31, (t) => 300 + 3400 * Math.sin(Math.min(1, t / 0.62) * Math.PI), (t) => Math.sin(Math.min(1, t / 0.62) * Math.PI) ** 2 * 1.5, 1.1),
  impact: () => mixDown([boom(), 1], [gust(0.9, 37, (t) => 5200 * Math.exp(-t * 3) + 400, (t) => Math.exp(-t * 5.5), 0.7), 0.35]),
  boom,
  heartbeat: () => mixDown([sweep(0.2, 78, 44, "sine", 0.07), 1], [sweep(0.2, 68, 40, "sine", 0.07), 0.7, 0.19]),
  riser: () => {
    const noise = noiseOf(41);
    const filter = createBandpass(2.2);
    const oscillator = createOscillator("saw");
    return render(1.6, (t) => {
      const p = t / 1.6;
      return (filter(noise(), 350 + 6500 * p * p) * 0.9 + oscillator(110 * 2 ** (p * 2)) * 0.12) * p * p * Math.min(1, (1.6 - t) * 90);
    });
  },
  rewind: () => {
    const oscillator = createOscillator("saw");
    const filter = createBandpass(3);
    const noise = noiseOf(43);
    return render(1.15, (t) => {
      const p = t / 1.15;
      const flutter = 1 + 0.35 * Math.sin(TAU * 17 * t);
      return filter(oscillator((500 + 1900 * Math.sin(p * Math.PI)) * flutter) * 0.55 + noise() * 0.6, 900 + 2600 * Math.sin(p * Math.PI)) * Math.min(1, t * 25, (1.15 - t) * 12);
    });
  },

  // Meme stingers.
  "meme-boom": () => {
    const dry = boom();
    return render(2.1, (t, i) => Math.tanh(((dry[i] ?? 0) + 0.45 * (dry[i - 7200] ?? 0) + 0.25 * (dry[i - 15_600] ?? 0)) * 2.6) * Math.min(1, (2.1 - t) * 3));
  },
  airhorn: () => mixDown(...[0, 0.16, 0.32, 0.48].map((at, i) => [brass(70, i === 3 ? 0.75 : 0.12, (t) => 1 + 0.03 * Math.exp(-t * 30), 5200), 1.1, at] as const)),
  "sad-trombone": () => mixDown(...[58, 57, 56].map((midi, i) => [brass(midi, 0.34, undefined, 1500), 1, i * 0.36] as const), [brass(55, 1.1, (t) => 1 - 0.05 * t + 0.02 * Math.sin(TAU * 6 * t), 1400), 1, 1.08]),
  "record-scratch": () => gust(0.5, 47, (t) => 900 + 3000 * Math.abs(Math.sin(TAU * 3.4 * t)), (t) => Math.abs(Math.sin(TAU * 3.4 * t)) * 2.2 * Math.exp(-t * 2), 4),
  bonk: () => mixDown([modal(64, 0.35, [[1, 0.9, 0.07], [2.4, 0.5, 0.04], [3.8, 0.2, 0.02]], 0.35), 1.2], [sweep(0.12, 340, 130, "sine", 0.04), 0.7]),
  boing: () => {
    const oscillator = createOscillator("triangle");
    return render(0.75, (t) => oscillator(190 * (1 + 0.55 * Math.sin(TAU * (13 - t * 6) * t) * Math.exp(-t * 3)) + 160 * t) * pluckEnvelope(t, 0.004, 0.26));
  },
  buzzer: () => {
    const [a, b] = [createOscillator("square"), createOscillator("saw")];
    return render(0.75, (t) => (a(116) * 0.4 + b(118.5) * 0.4) * Math.min(1, t * 200, (0.75 - t) * 60));
  },
  tada: () => mixDown([brass(60, 0.16), 0.7], [brass(64, 0.16), 0.6], [brass(67, 0.16), 0.6], ...[60, 64, 67, 72].map((midi) => [brass(midi, 1.15, undefined, 3600), 0.6, 0.2] as const)),
  "dun-dun-dun": () => mixDown(...[[50, 0, 0.4], [50, 0.45, 0.4], [44, 0.9, 1.5]].flatMap(([midi = 50, at = 0, length = 0.4]) => [0, 12, 15].map((step) => [brass(midi + step, length, undefined, 1700), 0.55, at] as const))),
  cheer: () => {
    const noise = noiseOf(53);
    const voices = [650, 1050, 1700, 2600].map(() => createBandpass(3));
    const claps = noiseOf(59);
    const clapFilter = createBandpass(1.6);
    let clap = 0;
    return render(2.6, (t) => {
      const source = noise();
      const crowd = voices.reduce((sum, voice, i) => sum + voice(source, [650, 1050, 1700, 2600][i]! * (1 + 0.1 * Math.sin(TAU * (0.8 + i * 0.37) * t))), 0);
      if (claps() > 0.9975) clap = 1;
      clap *= 0.9965;
      return (crowd * 0.32 + clapFilter(claps(), 1500) * clap * 0.7) * Math.min(1, t * 4) * Math.min(1, (2.6 - t) * 0.9);
    });
  },
  fart: () => {
    const oscillator = createOscillator("saw");
    const filter = createLowpass();
    const noise = noiseOf(61);
    let wobble = 0;
    return render(0.6, (t) => {
      wobble += 0.004 * (noise() - wobble);
      return filter(Math.tanh(oscillator(82 + wobble * 900 - t * 30) * 3), 620) * Math.min(1, t * 60, (0.6 - t) * 14) * 1.3;
    });
  },
  quack: () => {
    const oscillator = createOscillator("saw");
    const formant = createBandpass(5);
    return render(0.24, (t) => formant(oscillator(290 - t * 380), 1250 - t * 1400) * Math.min(1, t * 90, (0.24 - t) * 30) * 1.4);
  },
  ding: () => modal(88, 1.4, [[1, 0.8, 0.5], [2.01, 0.25, 0.25], [3, 0.1, 0.1]], 0.1),
} as const satisfies Record<string, Voice>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

function isBuiltIn(id: string): id is SoundId {
  return Object.hasOwn(SOUNDS, id);
}

/** Resolves sound ids to normalized buffers, caching every pitch. */
export class SoundBank {
  readonly #cache = new Map<string, Float32Array>();

  /** @param samples - Decoded mono files at 48 kHz, keyed by sound id. */
  constructor(private readonly samples: ReadonlyMap<string, Float32Array> = new Map()) {}

  /**
   * @param midi - Note for tonal built-ins; recordings and noises ignore it.
   * @param semitones - Shift applied to any sound, like a tape played faster or slower.
   */
  get(id: string, midi = 60, semitones = 0): Float32Array {
    const key = `${id}:${midi}:${semitones}`;
    const cached = this.#cache.get(key);
    if (cached) return cached;
    const custom = this.samples.get(id);
    if (!custom && !isBuiltIn(id)) {
      throw new Error(`Unknown sound "${id}". Built-ins: ${SOUND_IDS.join(", ")}. Or add assets/uploads/sfx/${id}.wav`);
    }
    const samples = shifted(normalized(custom ?? SOUNDS[id as SoundId](midi)), semitones);
    this.#cache.set(key, samples);
    return samples;
  }
}

/** Resamples, so a lower pitch also lasts longer. */
function shifted(samples: Float32Array, semitones: number): Float32Array {
  if (semitones === 0) return samples;
  const rate = 2 ** (semitones / 12);
  return Float32Array.from({ length: Math.floor(samples.length / rate) }, (_, index) => {
    const at = index * rate;
    const before = Math.floor(at);
    return lerp(samples[before] ?? 0, samples[before + 1] ?? 0, at - before);
  });
}

/** Scales to unit peak so mix gains mean the same for every sound. */
function normalized(samples: Float32Array): Float32Array {
  let peak = 1e-6;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  return samples.map((value) => value / peak);
}
