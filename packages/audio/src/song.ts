import type { Song } from "@sve/skins";
import { midiToHz, SAMPLE_RATE } from "./dsp";

/** Something new is heard: a drum, a chord, the next note of a melody. */
export interface Onset {
  timeSec: number;
  /** From 0 to 1, relative to the strongest of the song. */
  strength: number;
  /** Loudest pitch that follows, in the key of the song. */
  midi: number;
}

/** What the engine needs to know about a recording to follow it. */
export interface SongAnalysis {
  durationSec: number;
  bpm: number;
  /** MIDI note whose minor pentatonic scale fits the song best. */
  root: number;
  beats: number[];
  onsets: Onset[];
  /** Start of the most energetic stretch, on a beat. */
  suggestedSec: number;
}

const WINDOW = 2048;
const HOP = 480;
const HOP_SEC = HOP / SAMPLE_RATE;
const BANDS = 48;
const SILENCE = 1e-4;

/** Longest stretch a video needs, and the last instant a note may fall in it. */
const PART_SEC = 50;
/** The first moments belong to the viewer finding out what is on screen. */
const FIRST_NOTE_SEC = 0.7;
const BLOCK_SEC = 2.4;
const NOTE_GAP_SEC = 0.23;
/** Longest silence before the beat fills in. */
const HOLE_SEC = 1.5;
const MAX_NOTES = 90;
export const MIN_PART_SEC = 5;

/** In-place radix-2 FFT. */
function fft(real: Float64Array, imaginary: Float64Array): void {
  const size = real.length;
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j] ?? 0, real[i] ?? 0];
      [imaginary[i], imaginary[j]] = [imaginary[j] ?? 0, imaginary[i] ?? 0];
    }
  }
  for (let length = 2; length <= size; length *= 2) {
    const half = length / 2;
    const stepCos = Math.cos((-2 * Math.PI) / length);
    const stepSin = Math.sin((-2 * Math.PI) / length);
    for (let start = 0; start < size; start += length) {
      let [cos, sin] = [1, 0];
      for (let a = start; a < start + half; a += 1) {
        const b = a + half;
        const [realB, imaginaryB] = [real[b] ?? 0, imaginary[b] ?? 0];
        const x = realB * cos - imaginaryB * sin;
        const y = realB * sin + imaginaryB * cos;
        real[b] = (real[a] ?? 0) - x;
        imaginary[b] = (imaginary[a] ?? 0) - y;
        real[a] = (real[a] ?? 0) + x;
        imaginary[a] = (imaginary[a] ?? 0) + y;
        [cos, sin] = [cos * stepCos - sin * stepSin, cos * stepSin + sin * stepCos];
      }
    }
  }
}

const hann = (size: number): Float64Array => Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));

/** Loudness of each frame and how much new energy it brings, across the spectrum. */
function novelty(samples: Float32Array): { flux: Float64Array; level: Float64Array } {
  const frames = Math.ceil(samples.length / HOP);
  const window = hann(WINDOW);
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round(((40 * 400 ** (i / BANDS)) / SAMPLE_RATE) * WINDOW));
  const flux = new Float64Array(frames);
  const level = new Float64Array(frames);
  const real = new Float64Array(WINDOW);
  const imaginary = new Float64Array(WINDOW);
  let previous: Float64Array | undefined;
  let before: Float64Array | undefined;
  for (let frame = 0; frame < frames; frame += 1) {
    const start = frame * HOP - WINDOW / 2;
    let power = 0;
    for (let i = 0; i < WINDOW; i += 1) {
      const value = samples[start + i] ?? 0;
      power += value * value;
      real[i] = value * (window[i] ?? 0);
    }
    imaginary.fill(0);
    level[frame] = Math.sqrt(power / WINDOW);
    fft(real, imaginary);
    const bands = new Float64Array(BANDS);
    let rise = 0;
    for (let band = 0; band < BANDS; band += 1) {
      const from = edges[band] ?? 0;
      const to = Math.max(from + 1, edges[band + 1] ?? 0);
      let sum = 0;
      for (let bin = from; bin < to; bin += 1) sum += Math.sqrt((real[bin] ?? 0) ** 2 + (imaginary[bin] ?? 0) ** 2);
      bands[band] = Math.log1p(sum * 4);
      // Two frames back, and against the neighbors too, so vibrato is not an onset.
      if (before) rise += Math.max(0, (bands[band] ?? 0) - Math.max(before[band - 1] ?? 0, before[band] ?? 0, before[band + 1] ?? 0));
    }
    flux[frame] = rise;
    before = previous ?? bands;
    previous = bands;
  }
  return { flux, level };
}

/** Takes away the slow part, so a loud chorus and a quiet verse weigh the same. */
function sharpen(flux: Float64Array): Float64Array {
  const radius = Math.round(0.4 / HOP_SEC);
  const sums = new Float64Array(flux.length + 1);
  flux.forEach((value, i) => (sums[i + 1] = (sums[i] ?? 0) + value));
  return flux.map((value, i) => {
    const from = Math.max(0, i - radius);
    const to = Math.min(flux.length, i + radius + 1);
    return Math.max(0, value - (1.15 * ((sums[to] ?? 0) - (sums[from] ?? 0))) / (to - from));
  });
}

/** Beat period in frames: the lag at which the novelty repeats best, near common tempos. */
function beatPeriod(curve: Float64Array): number {
  const scoreAt = (lag: number): number => {
    let sum = 0;
    for (let i = lag; i < curve.length; i += 1) sum += (curve[i] ?? 0) * (curve[i - lag] ?? 0);
    return sum / Math.max(1, curve.length - lag);
  };
  const shortest = Math.round(60 / 190 / HOP_SEC);
  const longest = Math.round(60 / 55 / HOP_SEC);
  let best = Math.round(0.5 / HOP_SEC);
  let bestScore = 0;
  for (let lag = shortest; lag <= longest; lag += 1) {
    const octaves = Math.log2((lag * HOP_SEC) / 0.5);
    const score = (scoreAt(lag) + 0.5 * scoreAt(lag * 2)) * Math.exp(-0.5 * (octaves / 0.9) ** 2);
    if (score > bestScore) [best, bestScore] = [lag, score];
  }
  return best;
}

/** Dynamic programming over the whole song: beats sit on novelty and keep a steady pace. */
function trackBeats(curve: Float64Array, period: number): number[] {
  if (curve.length === 0) return [];
  const peak = curve.reduce((highest, value) => Math.max(highest, value), 1e-9);
  const total = new Float64Array(curve.length);
  const origin = new Int32Array(curve.length).fill(-1);
  for (let i = 0; i < curve.length; i += 1) {
    let best = 0;
    for (let lag = Math.round(period / 2); lag <= period * 2 && lag <= i; lag += 1) {
      const score = (total[i - lag] ?? 0) - 3 * Math.log(lag / period) ** 2;
      if (score > best) [best, origin[i]] = [score, i - lag];
    }
    total[i] = best + (curve[i] ?? 0) / peak;
  }
  let at = Math.max(0, curve.length - period);
  for (let i = at; i < curve.length; i += 1) if ((total[i] ?? 0) > (total[at] ?? 0)) at = i;
  const beats: number[] = [];
  for (; at >= 0; at = origin[at] ?? -1) beats.push(at * HOP_SEC);
  return beats.reverse();
}

function pickPeaks(curve: Float64Array, level: Float64Array): { timeSec: number; strength: number }[] {
  const peaks: { frame: number; value: number }[] = [];
  const reach = 4;
  for (let i = 0; i < curve.length; i += 1) {
    const value = curve[i] ?? 0;
    if (value <= 0 || Math.max(level[i] ?? 0, level[i + 3] ?? 0) < SILENCE) continue;
    let highest = true;
    for (let j = Math.max(0, i - reach); j <= i + reach && highest; j += 1) highest = (curve[j] ?? 0) < value || j >= i;
    if (highest && !Array.from(curve.subarray(i + 1, i + reach + 1)).some((next) => next > value)) peaks.push({ frame: i, value });
  }
  // The 95th percentile: one door slam must not make every note look weak.
  const loud = [...peaks].sort((a, b) => a.value - b.value)[Math.floor(peaks.length * 0.95)]?.value ?? 1;
  return peaks
    .map(({ frame, value }) => ({ timeSec: frame * HOP_SEC, strength: Math.min(1, value / loud) }))
    .filter(({ strength }) => strength > 0.12);
}

const LOWEST = 57;
const PITCHES = 32;
const DECIMATION = 4;
const PITCH_WINDOW = 2048;

/** How present each semitone from `LOWEST` up is right after an instant. */
function pitchesAt(samples: Float32Array, timeSec: number, window: Float64Array): Float64Array {
  const start = Math.round((timeSec + 0.02) * SAMPLE_RATE);
  const slow = Float64Array.from(window, (weight, i) => {
    const at = start + i * DECIMATION;
    return weight * ((samples[at] ?? 0) + (samples[at + 1] ?? 0) + (samples[at + 2] ?? 0) + (samples[at + 3] ?? 0));
  });
  const strengths = Float64Array.from({ length: PITCHES }, (_, index) => {
    const turn = 2 * Math.cos((2 * Math.PI * midiToHz(LOWEST + index) * DECIMATION) / SAMPLE_RATE);
    let [last, older] = [0, 0];
    for (const value of slow) [last, older] = [value + turn * last - older, last];
    return Math.sqrt(Math.max(0, last * last + older * older - turn * last * older));
  });
  return strengths.map((strength, index) => strength + 0.5 * (strengths[index + 12] ?? 0));
}

const SCALE = [0, 3, 5, 7, 10];

/** Listens to a recording: tempo, beats, onsets, key and best stretch. */
export function analyzeSong(samples: Float32Array): SongAnalysis {
  const durationSec = samples.length / SAMPLE_RATE;
  const { flux, level } = novelty(samples);
  const curve = sharpen(flux);
  const period = beatPeriod(curve);
  const beats = trackBeats(curve, period);
  const peaks = pickPeaks(curve, level);

  const window = hann(PITCH_WINDOW);
  const heard = peaks.map(({ timeSec }) => pitchesAt(samples, timeSec, window));
  const chroma = new Float64Array(12);
  for (const strengths of heard) {
    const loudest = Math.max(1e-9, ...strengths);
    strengths.forEach((strength, index) => (chroma[(LOWEST + index) % 12] = (chroma[(LOWEST + index) % 12] ?? 0) + strength / loudest));
  }
  const fit = (tonic: number): number => SCALE.reduce((sum, step) => sum + (chroma[(tonic + step) % 12] ?? 0), 0);
  // Between 52 and 63, where the built-in sounds are at their best.
  const root = Array.from({ length: 12 }, (_, i) => 52 + i).reduce((best, midi) => (fit(midi) > fit(best) ? midi : best));

  const onsets = peaks.map(({ timeSec, strength }, i) => {
    const strengths = heard[i] ?? new Float64Array(PITCHES);
    let best = -1;
    strengths.forEach((value, index) => {
      if (SCALE.includes((LOWEST + index - root + 120) % 12) && value > (strengths[best] ?? 0)) best = index;
    });
    return { timeSec, strength, midi: LOWEST + Math.max(0, best) };
  });
  const analysis = { durationSec, bpm: 60 / (period * HOP_SEC), root, beats, onsets };
  return { ...analysis, suggestedSec: liveliest(analysis, level) };
}

/** Where to start a video: the loudest and busiest stretch, on a beat. */
function liveliest({ durationSec, beats, onsets }: Omit<SongAnalysis, "suggestedSec">, level: Float64Array): number {
  const audible = Math.max(0, level.findIndex((value) => value > 20 * SILENCE)) * HOP_SEC;
  if (durationSec - audible <= PART_SEC) return round(audible);
  const sums = new Float64Array(level.length + 1);
  level.forEach((value, i) => (sums[i + 1] = (sums[i] ?? 0) + value));
  const mean = (sums[level.length] ?? 0) / level.length;
  let best = audible;
  let bestScore = -Infinity;
  for (const beat of beats) {
    if (beat < audible || beat > durationSec - PART_SEC) continue;
    const from = Math.floor(beat / HOP_SEC);
    const span = Math.floor(PART_SEC / HOP_SEC);
    const loudness = ((sums[Math.min(level.length, from + span)] ?? 0) - (sums[from] ?? 0)) / span / Math.max(mean, 1e-9);
    const opening = onsets.find(({ timeSec }) => Math.abs(timeSec - beat) < 0.05)?.strength ?? 0;
    const score = loudness + 0.12 * opening;
    if (score > bestScore) [best, bestScore] = [beat, score];
  }
  return round(best);
}

const round = (seconds: number): number => Math.round(seconds * 1000) / 1000;

/**
 * Cuts a song for one video, from `fromSec` on, and picks the onsets that the
 * picture will hit: the strongest ones, favoring the beat, at an even rate
 * that eyes can follow. A song too short for a video repeats on a whole bar.
 */
export function cutSong(id: string, analysis: SongAnalysis, fromSec = analysis.suggestedSec): Song {
  const start = Math.min(Math.max(0, fromSec), Math.max(0, analysis.durationSec - MIN_PART_SEC));
  const remaining = analysis.durationSec - start;
  const beatSec = 60 / analysis.bpm;
  let loopSec = remaining;
  if (remaining < PART_SEC + 12) {
    const beats = analysis.beats.filter((beat) => beat >= start - 0.02);
    const first = beats[0];
    // Whole bars of four, measured on the beats themselves because a pace may drift.
    const last = beats[Math.floor((beats.length - 1) / 4) * 4];
    if (first !== undefined && last !== undefined && last - first >= MIN_PART_SEC - beatSec) loopSec = last - first;
  }

  const nearBeat = (timeSec: number): boolean => analysis.beats.some((beat) => Math.abs(beat - timeSec) < 0.05);
  const within = (timeSec: number): boolean => timeSec >= start && timeSec < start + loopSec;
  const heard = analysis.onsets.filter(({ timeSec }) => within(timeSec)).map((onset) => ({ ...onset, weight: onset.strength + (nearBeat(onset.timeSec) ? 0.2 : 0) }));
  // Under a held chord the beat goes on; anywhere else it would be a hit that nobody hears.
  const isHole = (beat: number): boolean => (heard.find(({ timeSec }) => timeSec > beat)?.timeSec ?? start + loopSec) - (heard.findLast(({ timeSec }) => timeSec <= beat)?.timeSec ?? start) > HOLE_SEC;
  const silent = analysis.beats
    .filter((beat) => within(beat) && isHole(beat) && !heard.some(({ timeSec }) => Math.abs(timeSec - beat) < NOTE_GAP_SEC))
    .map((beat) => ({ timeSec: beat, strength: 0, midi: heard.findLast(({ timeSec }) => timeSec < beat)?.midi ?? analysis.root + 12, weight: 0.1 }));
  const once = [...heard, ...silent].map((onset) => ({ ...onset, timeSec: onset.timeSec - start }));
  const candidates = Array.from({ length: Math.ceil(PART_SEC / loopSec) }, (_, lap) => once.map((onset) => ({ ...onset, timeSec: onset.timeSec + lap * loopSec })))
    .flat()
    .filter(({ timeSec }) => timeSec >= FIRST_NOTE_SEC && timeSec <= PART_SEC);

  const mean = candidates.reduce((sum, { weight }) => sum + weight, 0) / PART_SEC;
  const chosen: typeof candidates = [];
  for (let from = 0; from < PART_SEC; from += BLOCK_SEC) {
    const block = candidates.filter(({ timeSec }) => timeSec >= from && timeSec < from + BLOCK_SEC).sort((a, b) => b.weight - a.weight || a.timeSec - b.timeSec);
    const energy = block.reduce((sum, { weight }) => sum + weight, 0) / BLOCK_SEC / Math.max(mean, 1e-9);
    const quota = energy > 1.25 ? 5 : energy < 0.6 ? 3 : 4;
    let taken = 0;
    for (const candidate of block) {
      if (taken === quota) break;
      if (chosen.some(({ timeSec }) => Math.abs(timeSec - candidate.timeSec) < NOTE_GAP_SEC)) continue;
      chosen.push(candidate);
      taken += 1;
    }
  }
  const notes = chosen
    .sort((a, b) => a.timeSec - b.timeSec)
    .slice(0, MAX_NOTES)
    .map(({ timeSec, midi }): [number, number] => [round(timeSec), midi]);
  return { id, fromSec: round(start), loopSec: round(loopSec), root: analysis.root, notes };
}
