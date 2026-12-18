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

function chipNote(
  mix: Float32Array,
  startSec: number,
  frequencyHz: number,
  durationSec: number,
  waveform: Waveform,
  gain: number,
  duty = 0.5,
): void {
  const length = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  const samples = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i += 1) {
    phase += frequencyHz / SAMPLE_RATE;
    const cycle = phase - Math.floor(phase);
    const raw =
      waveform === "square" ? (cycle < duty ? 0.72 : -0.72) : oscillator(waveform, phase);
    const attack = Math.min(1, i / (SAMPLE_RATE * 0.004));
    const release = Math.exp(-2.4 * (i / length));
    samples[i] = raw * attack * release;
  }
  addSamples(mix, startSec, lowpass(samples, waveform === "square" ? 0.62 : 0.85), gain);
}

function noiseHit(
  mix: Float32Array,
  startSec: number,
  durationSec: number,
  gain: number,
  noise: () => number,
  brightness = 0.5,
): void {
  const length = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  const samples = new Float32Array(length);
  let state = 0;
  let previous = 0;
  for (let i = 0; i < length; i += 1) {
    const white = noise();
    state += brightness * (white - state);
    samples[i] = (state * 0.7 + (white - previous) * 0.45) * Math.exp(-6 * (i / length));
    previous = white;
  }
  addSamples(mix, startSec, samples, gain);
}

/**
 * Synthesizes an actual chiptune track under the event SFX: a I-V-vi-IV
 * chord loop with square-wave arpeggios, a call-and-response lead motif,
 * triangle bass and noise drums. Intensity rises across the video so the
 * final stretch feels like a boss fight instead of a looped groove.
 */
function addChiptuneMusic(
  mix: Float32Array,
  durationSec: number,
  profile: AudioProfile,
  noise: () => number,
): void {
  const groove = profile.groove;
  if (!groove) return;
  const beatSec = 60 / groove.bpm;
  const stepSec = beatSec / 4;
  const chordRoots = [0, 7, 9, 5];
  const chordTones = [0, 4, 7, 12, 16, 19, 24];
  const leadMotif = [4, -1, 5, 4, 2, -1, 3, 4, 5, -1, 7, 5, 4, 3, 2, -1];
  const bassPattern = [0, 0, 12, 0, 0, 7, 12, 10];
  const totalSteps = Math.floor(durationSec / stepSec);

  for (let step = 0; step < totalSteps; step += 1) {
    const timeSec = step * stepSec;
    const progress = timeSec / Math.max(1, durationSec);
    const fade = Math.min(1, timeSec / 0.8, Math.max(0, (durationSec - timeSec) / 1.6));
    if (fade <= 0) continue;
    const intensity = 0.55 + Math.min(0.45, progress * 0.6);
    const bar = Math.floor(step / 16);
    const stepInBar = step % 16;
    const chordRoot = chordRoots[bar % chordRoots.length] ?? 0;
    const rootHz = profile.scaleRootHz * Math.pow(2, chordRoot / 12);

    if (stepInBar % 4 === 0) {
      addNote(
        mix,
        timeSec,
        54,
        { waveform: "sine", instrument: "drum", baseHz: 54, decaySec: 0.24, gain: groove.kickGain * 1.25, pitchBend: 1 },
        fade,
        noise,
      );
    }
    if (stepInBar === 4 || stepInBar === 12) {
      noiseHit(mix, timeSec, 0.13, 0.16 * intensity * fade, noise, 0.42);
    }
    if (stepInBar % 2 === 0) {
      noiseHit(
        mix,
        timeSec,
        0.04,
        groove.hatGain * (stepInBar % 4 === 2 ? 1.5 : 0.8) * fade,
        noise,
        0.85,
      );
    }
    if (stepInBar % 2 === 0) {
      const bassSemitone = bassPattern[(stepInBar / 2) % bassPattern.length] ?? 0;
      chipNote(
        mix,
        timeSec,
        (rootHz / 2) * Math.pow(2, bassSemitone / 12),
        stepSec * 1.9,
        "triangle",
        groove.bassGain * 0.85 * fade,
      );
    }
    const arpTone = chordTones[(step * 2 + bar) % chordTones.length] ?? 0;
    chipNote(
      mix,
      timeSec,
      rootHz * Math.pow(2, arpTone / 12),
      stepSec * 0.92,
      "square",
      0.055 * intensity * fade,
      0.25,
    );
    const leadStep = leadMotif[stepInBar] ?? -1;
    if (leadStep >= 0 && progress > 0.06) {
      chipNote(
        mix,
        timeSec,
        scaleNote(profile, leadStep + (bar % 4 === 3 ? 2 : 0)) * 2,
        stepSec * 1.7,
        "square",
        0.022 * intensity * fade,
        0.5,
      );
    }
    if (progress > 0.78 && stepInBar % 2 === 1) {
      chipNote(mix, timeSec, rootHz * 4, stepSec * 0.7, "square", 0.035 * fade, 0.125);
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
 * Inter-sample (true-peak) ceiling for the master. Sample-peak
 * normalization alone is not enough: dense square-wave chiptune overshoots
 * between samples, and AAC encoding of the previews measured up to
 * +3.7 dBTP, which clips on phone speakers. Limiting the oversampled peak
 * to this ceiling keeps the encoded file at or below roughly -1 dBTP.
 */
export const TRUE_PEAK_CEILING = 0.62;

function cubicPeak(a: number, b: number, c: number, d: number): number {
  let peak = Math.max(Math.abs(b), Math.abs(c));
  for (const t of [0.25, 0.5, 0.75]) {
    const t2 = t * t;
    const t3 = t2 * t;
    const value =
      0.5 *
      (2 * b +
        (-a + c) * t +
        (2 * a - 5 * b + 4 * c - d) * t2 +
        (-a + 3 * b - 3 * c + d) * t3);
    peak = Math.max(peak, Math.abs(value));
  }
  return peak;
}

/**
 * Applies lookahead gain reduction so the 4x-oversampled (cubic-interpolated)
 * peak stays under {@link TRUE_PEAK_CEILING}. The gain envelope is smoothed
 * backward (lookahead attack) and forward (release) to avoid pumping clicks.
 */
function truePeakLimit(mix: Float32Array): void {
  const gain = new Float32Array(mix.length).fill(1);
  for (let i = 0; i < mix.length; i += 1) {
    const peak = cubicPeak(
      mix[i - 1] ?? 0,
      mix[i] ?? 0,
      mix[i + 1] ?? 0,
      mix[i + 2] ?? 0,
    );
    if (peak > TRUE_PEAK_CEILING) gain[i] = TRUE_PEAK_CEILING / peak;
  }
  const attackSlope = 1 / (0.005 * SAMPLE_RATE);
  for (let i = mix.length - 2; i >= 0; i -= 1) {
    gain[i] = Math.min(gain[i] ?? 1, (gain[i + 1] ?? 1) + attackSlope);
  }
  const release = Math.exp(-1 / (0.08 * SAMPLE_RATE));
  for (let i = 1; i < mix.length; i += 1) {
    const ceiling = 1 - (1 - (gain[i - 1] ?? 1)) * release;
    gain[i] = Math.min(gain[i] ?? 1, ceiling);
  }
  for (let i = 0; i < mix.length; i += 1) {
    mix[i] = (mix[i] ?? 0) * (gain[i] ?? 1);
  }
}

/**
 * Renders a mono audio stem from simulation events and a skin audio profile.
 *
 * Conversion notes climb the skin scale and, when a groove is configured,
 * quantize to its sixteenth-note grid over a synthesized chiptune track
 * (chord loop, arpeggios, triangle bass, noise drums), while collisions,
 * conversions and merges advance an original event-driven lead melody note
 * by note, so the physics itself plays the song, so a
 * takeover sounds like music. Hard physical collisions add ticks whose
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

  addChiptuneMusic(mix, durationSec, profile, noise);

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

  const eventMelody = [
    7, 5, 4, 5, 7, 9, 7, 5, 4, 5, 7, 7, 5, 4, 2, 4, 7, 5, 4, 5, 7, 9, 11, 9,
    7, 5, 4, 5, 4, 2, 0, 2,
  ];
  let melodyStep = 0;
  let lastMelodySec = -Infinity;
  const playEventMelody = (timeSec: number, intensity: number, octave = 2): void => {
    if (timeSec - lastMelodySec < 0.055) return;
    lastMelodySec = timeSec;
    const step = eventMelody[melodyStep % eventMelody.length] ?? 0;
    melodyStep += 1;
    chipNote(
      mix,
      quantize(timeSec, profile),
      scaleNote(profile, step) * octave,
      0.24,
      "square",
      0.085 + intensity * 0.075,
      0.25,
    );
  };

  let lastConvertSec = -Infinity;
  let lastCollisionSec = -Infinity;
  let convertStep = 0;
  for (const event of events) {
    switch (event.type) {
      case "collide": {
        const gain = (profile.collisionGain ?? 0.08) * 1.9 * event.intensity;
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
        playEventMelody(event.timeSec, event.intensity);
        break;
      }
      case "convert": {
        if (event.timeSec - lastConvertSec < CONVERT_THROTTLE_SEC) break;
        lastConvertSec = event.timeSec;
        const step = convertStep % (profile.scaleSemitones.length * 2);
        convertStep += 1;
        playEventMelody(event.timeSec, event.intensity);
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
      case "eliminate-faction": {
        addNote(mix, event.timeSec, profile.sfx.eliminateFaction.baseHz, profile.sfx.eliminateFaction, 1.35, noise);
        noiseHit(mix, event.timeSec, 0.34, 0.34, noise, 0.3);
        chipNote(mix, event.timeSec, scaleNote(profile, 7), 0.42, "square", 0.12, 0.5);
        chipNote(mix, event.timeSec + 0.13, scaleNote(profile, 3), 0.42, "square", 0.12, 0.5);
        chipNote(mix, event.timeSec + 0.26, scaleNote(profile, 0), 0.55, "square", 0.13, 0.5);
        break;
      }
      case "merge": {
        playEventMelody(event.timeSec, Math.min(1, event.intensity + 0.25));
        const at = quantize(event.timeSec, profile);
        const step = 2 + Math.round(event.intensity * 6);
        addNote(mix, at, scaleNote(profile, step), profile.sfx.milestone, 1.15, noise);
        chipNote(mix, at, scaleNote(profile, step) * 2, 0.22, "square", 0.09 + event.intensity * 0.08, 0.25);
        addNote(
          mix,
          at,
          66,
          { waveform: "sine", instrument: "drum", baseHz: 66, decaySec: 0.3, gain: 0.32 + event.intensity * 0.3, pitchBend: 1 },
          1,
          noise,
        );
        if (event.intensity > 0.55) {
          for (let i = 0; i < 3; i += 1) {
            chipNote(mix, at + i * 0.055, scaleNote(profile, step + i * 2) * 2, 0.18, "square", 0.08, 0.125);
          }
        }
        break;
      }
      case "power-up": {
        playEventMelody(event.timeSec, 1);
        const at = quantize(event.timeSec, profile);
        for (let i = 0; i < 6; i += 1) {
          chipNote(mix, at + i * 0.045, scaleNote(profile, i) * 2, 0.16, "square", 0.1, 0.25);
        }
        addNote(mix, at + 0.27, scaleNote(profile, 7) * 2, profile.sfx.milestone, 1.1, noise);
        noiseHit(mix, at, 0.28, 0.1, noise, 0.8);
        break;
      }
      case "story": {
        const at = quantize(event.timeSec, profile);
        chipNote(mix, at, scaleNote(profile, 0) * 2, 0.34, "square", 0.11, 0.5);
        chipNote(mix, at + 0.11, scaleNote(profile, 4) * 2, 0.34, "square", 0.11, 0.5);
        chipNote(mix, at + 0.22, scaleNote(profile, 7) * 2, 0.5, "square", 0.13, 0.5);
        addNote(
          mix,
          at,
          58,
          { waveform: "sine", instrument: "drum", baseHz: 58, decaySec: 0.4, gain: 0.45, pitchBend: 1 },
          1,
          noise,
        );
        break;
      }
      case "milestone":
        addNote(mix, quantize(event.timeSec, profile), scaleNote(profile, 4), profile.sfx.milestone, 1.05, noise);
        chipNote(mix, quantize(event.timeSec, profile), scaleNote(profile, 7) * 2, 0.24, "square", 0.08, 0.25);
        break;
      case "victory": {
        for (let i = 0; i < 8; i += 1) {
          addNote(mix, quantize(event.timeSec + i * 0.13, profile), scaleNote(profile, i + 2), profile.sfx.victory, 1.15, noise);
          chipNote(mix, quantize(event.timeSec + i * 0.13, profile), scaleNote(profile, i + 2) * 2, 0.3, "square", 0.09, 0.5);
        }
        noiseHit(mix, event.timeSec, 0.5, 0.16, noise, 0.75);
        break;
      }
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
    const drive = Math.min(3.6, 0.235 / Math.max(rms, 0.001));
    let compressedPeak = 0;
    for (let i = 0; i < mix.length; i += 1) {
      mix[i] = Math.tanh((mix[i] ?? 0) * drive);
      compressedPeak = Math.max(compressedPeak, Math.abs(mix[i] ?? 0));
    }
    const normalize = 1.05 / Math.max(compressedPeak, 0.001);
    for (let i = 0; i < mix.length; i += 1) {
      mix[i] = (mix[i] ?? 0) * normalize;
    }
    truePeakLimit(mix);
  }
  return mix;
}
