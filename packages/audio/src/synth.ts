import type { SimEvent } from "@sve/core";
import type { AudioProfile, SfxRecipe, Waveform } from "./profile.js";

/** Sample rate of rendered audio stems. */
export const SAMPLE_RATE = 44_100;

const CONVERT_THROTTLE_SEC = 0.055;
const COLLISION_THROTTLE_SEC = 0.05;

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

/** Deterministic noise source so renders are reproducible. */
function createNoise(seed = 22222): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  };
}

function addSamples(mix: Float32Array, startSec: number, samples: Float32Array, gain: number): void {
  const start = Math.floor(startSec * SAMPLE_RATE);
  for (let i = 0; i < samples.length && start + i < mix.length; i += 1) {
    if (start + i >= 0) mix[start + i] = (mix[start + i] ?? 0) + (samples[i] ?? 0) * gain;
  }
}

function lowpass(samples: Float32Array, brightness: number): Float32Array {
  const coefficient = 0.04 + brightness * 0.9;
  let state = 0;
  for (let i = 0; i < samples.length; i += 1) {
    state += coefficient * ((samples[i] ?? 0) - state);
    samples[i] = state;
  }
  return samples;
}

function renderInstrument(frequencyHz: number, recipe: SfxRecipe, noise: () => number): Float32Array {
  const length = Math.max(1, Math.floor(recipe.decaySec * SAMPLE_RATE));
  const samples = new Float32Array(length);
  const instrument = recipe.instrument ?? "synth";

  if (instrument === "pluck") {
    const period = Math.max(2, Math.round(SAMPLE_RATE / frequencyHz));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i += 1) ring[i] = noise();
    let index = 0;
    for (let i = 0; i < length; i += 1) {
      const current = ring[index] ?? 0;
      const next = ring[(index + 1) % period] ?? 0;
      ring[index] = 0.996 * 0.5 * (current + next);
      samples[i] = current * Math.exp(-2.2 * (i / length));
      index = (index + 1) % period;
    }
    return lowpass(samples, recipe.brightness ?? 0.7);
  }

  if (instrument === "bubble") {
    let phase = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const sweep = 0.55 + 1.5 * Math.min(1, t * 3);
      phase += (frequencyHz * sweep * recipe.pitchBend) / SAMPLE_RATE;
      const click = i < SAMPLE_RATE * 0.004 ? noise() * 0.35 : 0;
      samples[i] = (Math.sin(phase * Math.PI * 2) + click) * Math.exp(-5.5 * t) * Math.min(1, t * 60);
    }
    return samples;
  }

  if (instrument === "coin") {
    let phase = 0;
    for (let i = 0; i < length; i += 1) {
      const frequency = i / SAMPLE_RATE < 0.07 ? frequencyHz : frequencyHz * 1.5;
      phase += frequency / SAMPLE_RATE;
      samples[i] = oscillator("square", phase) * Math.exp(-3.5 * (i / length));
    }
    return lowpass(samples, recipe.brightness ?? 0.45);
  }

  if (instrument === "brass") {
    const phases = [0, 0.13, 0.29];
    const detunes = [1, 1.004, 0.996];
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      let value = 0;
      for (let voice = 0; voice < 3; voice += 1) {
        phases[voice] = (phases[voice] ?? 0) + (frequencyHz * (detunes[voice] ?? 1)) / SAMPLE_RATE;
        value += oscillator("sawtooth", phases[voice] ?? 0) / 3;
      }
      const attack = Math.min(1, i / SAMPLE_RATE / 0.035);
      samples[i] = value * attack * Math.exp(-2.4 * t);
    }
    return lowpass(samples, recipe.brightness ?? 0.32);
  }

  if (instrument === "drum") {
    let phase = 0;
    let noiseState = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const frequency = frequencyHz * (1.6 - 1.1 * Math.min(1, t * 2.5));
      phase += frequency / SAMPLE_RATE;
      noiseState += 0.18 * (noise() - noiseState);
      samples[i] =
        (Math.sin(phase * Math.PI * 2) + noiseState * 0.7) * Math.exp(-6 * t) * Math.min(1, t * 80);
    }
    return samples;
  }

  let phase = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / length;
    const frequency = frequencyHz * (1 + (recipe.pitchBend - 1) * t);
    phase += frequency / SAMPLE_RATE;
    const envelope = Math.exp(-4.5 * t) * Math.min(1, t * 40);
    const harmonic = oscillator(recipe.waveform, phase * 2) * 0.25;
    samples[i] = (oscillator(recipe.waveform, phase) + harmonic) * envelope;
  }
  return lowpass(samples, recipe.brightness ?? 0.85);
}

function addNote(
  mix: Float32Array,
  startSec: number,
  frequencyHz: number,
  recipe: SfxRecipe,
  gainScale: number,
  noise: () => number,
): void {
  addSamples(mix, startSec, renderInstrument(frequencyHz, recipe, noise), recipe.gain * gainScale);
}

function scaleNote(profile: AudioProfile, step: number): number {
  const scale = profile.scaleSemitones;
  const octave = Math.floor(step / scale.length);
  const semitone = (scale[step % scale.length] ?? 0) + octave * 12;
  return profile.scaleRootHz * Math.pow(2, semitone / 12);
}

function quantize(timeSec: number, profile: AudioProfile): number {
  if (!profile.groove?.quantize) return timeSec;
  const sixteenth = 60 / profile.groove.bpm / 4;
  return Math.round(timeSec / sixteenth) * sixteenth;
}

function addGroove(mix: Float32Array, durationSec: number, profile: AudioProfile, noise: () => number): void {
  const groove = profile.groove;
  if (!groove) return;
  const beatSec = 60 / groove.bpm;
  const bassPattern = [0, -1, 0, -1, 7, -1, 5, -1];
  for (let beat = 0; beat * beatSec < durationSec; beat += 1) {
    const timeSec = beat * beatSec;
    const fade = Math.min(1, timeSec / 1.5, Math.max(0, (durationSec - timeSec) / 2));
    if (groove.kickGain > 0) {
      addNote(
        mix,
        timeSec,
        58,
        { waveform: "sine", instrument: "drum", baseHz: 58, decaySec: 0.22, gain: groove.kickGain, pitchBend: 1 },
        fade,
        noise,
      );
    }
    if (groove.hatGain > 0) {
      const hat = new Float32Array(Math.floor(0.045 * SAMPLE_RATE));
      let previous = 0;
      for (let i = 0; i < hat.length; i += 1) {
        const white = noise();
        hat[i] = (white - previous) * Math.exp(-7 * (i / hat.length));
        previous = white;
      }
      addSamples(mix, timeSec + beatSec / 2, hat, groove.hatGain * fade);
    }
    const semitone = bassPattern[beat % bassPattern.length] ?? -1;
    if (groove.bassGain > 0 && semitone >= 0) {
      addNote(
        mix,
        timeSec,
        (profile.scaleRootHz / 2) * Math.pow(2, semitone / 12),
        {
          waveform: "triangle",
          instrument: "pluck",
          baseHz: profile.scaleRootHz / 2,
          decaySec: beatSec * 0.9,
          gain: groove.bassGain,
          pitchBend: 1,
          brightness: 0.5,
        },
        fade,
        noise,
      );
    }
  }
}

function addReverb(mix: Float32Array, mixAmount: number): void {
  if (mixAmount <= 0) return;
  const delaySamples = Math.floor(0.23 * SAMPLE_RATE);
  const dry = Float32Array.from(mix);
  let state = 0;
  for (let i = delaySamples; i < mix.length; i += 1) {
    state += 0.35 * ((dry[i - delaySamples] ?? 0) + state * 0.32 - state);
    mix[i] = (mix[i] ?? 0) + state * mixAmount;
  }
}

/**
 * Renders a mono audio stem from simulation events and a skin audio profile.
 *
 * Conversion notes climb the skin scale and, when a groove is configured,
 * quantize to its sixteenth-note grid over a kick/hat/bass bed, so a
 * takeover sounds like music. Hard physical collisions add soft ticks whose
 * gain follows impact speed. Ambience is a slow pad under everything;
 * victory is a short scale arpeggio.
 *
 * @param events - Simulation events in chronological order.
 * @param durationSec - Total stem length, including the victory tail.
 * @param profile - Sound identity supplied by the active skin.
 * @returns Mono samples in roughly [-1, 1], soft-clipped and peak-normalized.
 */
export function renderEventAudio(
  events: readonly SimEvent[],
  durationSec: number,
  profile: AudioProfile,
): Float32Array {
  const mix = new Float32Array(Math.ceil(durationSec * SAMPLE_RATE));
  const noise = createNoise();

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
        oscillator(profile.ambience.waveform, phase) * profile.ambience.gain * fadeIn * fadeOut * breathe;
    }
  }

  addGroove(mix, durationSec, profile, noise);

  const firstEventSec = events[0]?.timeSec ?? 0;
  if (firstEventSec > 1.2) {
    for (let i = 0; i < 3; i += 1) {
      addNote(mix, 0.15 + i * 0.7, scaleNote(profile, i * 2), profile.sfx.milestone, 0.9, noise);
    }
    addNote(
      mix,
      firstEventSec - 0.08,
      72,
      { waveform: "sine", instrument: "drum", baseHz: 72, decaySec: 0.5, gain: 0.6, pitchBend: 1 },
      1,
      noise,
    );
  }

  let lastConvertSec = -Infinity;
  let lastCollisionSec = -Infinity;
  let convertStep = 0;
  for (const event of events) {
    switch (event.type) {
      case "collide": {
        const gain = (profile.collisionGain ?? 0.08) * event.intensity;
        if (gain <= 0 || event.timeSec - lastCollisionSec < COLLISION_THROTTLE_SEC) break;
        lastCollisionSec = event.timeSec;
        const tick = new Float32Array(Math.floor(0.035 * SAMPLE_RATE));
        let state = 0;
        for (let i = 0; i < tick.length; i += 1) {
          state += 0.45 * (noise() - state);
          tick[i] =
            (state + Math.sin(i * (0.35 + event.intensity * 0.4)) * 0.4) *
            Math.exp(-8 * (i / tick.length));
        }
        addSamples(mix, event.timeSec, tick, gain);
        break;
      }
      case "convert": {
        if (event.timeSec - lastConvertSec < CONVERT_THROTTLE_SEC) break;
        lastConvertSec = event.timeSec;
        const step = convertStep % (profile.scaleSemitones.length * 2);
        convertStep += 1;
        addNote(
          mix,
          quantize(event.timeSec, profile),
          scaleNote(profile, step),
          profile.sfx.convert,
          0.5 + event.intensity * 0.5,
          noise,
        );
        break;
      }
      case "eliminate-faction":
        addNote(mix, event.timeSec, profile.sfx.eliminateFaction.baseHz, profile.sfx.eliminateFaction, 1, noise);
        break;
      case "milestone":
      case "power-up":
      case "merge":
        addNote(mix, quantize(event.timeSec, profile), scaleNote(profile, 4), profile.sfx.milestone, 0.8, noise);
        break;
      case "victory":
        for (let i = 0; i < 5; i += 1) {
          addNote(mix, quantize(event.timeSec + i * 0.14, profile), scaleNote(profile, i + 2), profile.sfx.victory, 1, noise);
        }
        break;
    }
  }

  addReverb(mix, profile.reverbMix ?? 0.12);

  let peak = 0;
  let sumSquares = 0;
  for (let i = 0; i < mix.length; i += 1) {
    mix[i] = Math.tanh((mix[i] ?? 0) * profile.masterGain);
    peak = Math.max(peak, Math.abs(mix[i] ?? 0));
    sumSquares += (mix[i] ?? 0) ** 2;
  }
  if (peak > 0) {
    const rms = Math.sqrt(sumSquares / mix.length);
    const drive = Math.min(3.2, 0.19 / Math.max(rms, 0.001));
    let compressedPeak = 0;
    for (let i = 0; i < mix.length; i += 1) {
      mix[i] = Math.tanh((mix[i] ?? 0) * drive);
      compressedPeak = Math.max(compressedPeak, Math.abs(mix[i] ?? 0));
    }
    const normalize = 0.8 / Math.max(compressedPeak, 0.001);
    for (let i = 0; i < mix.length; i += 1) {
      mix[i] = (mix[i] ?? 0) * normalize;
    }
  }
  return mix;
}
