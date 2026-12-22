import type { AudioIdentity } from "@sve/skins";
import { createBandpass, createLowpass, createNoise, createOscillator, midiToHz, pluckEnvelope, render, SAMPLE_RATE, type StereoMix } from "./dsp";
import { BEATS_PER_BAR, chordAt, chordNote } from "./harmony";
import type { SoundBank } from "./sounds";

/** A stretch of music with its own bar grid, so drops land on the payoff. */
export interface Section {
  fromSec: number;
  toSec: number;
  /** Arrangement density in [0, 1]. */
  intensity: number;
}

interface Kit {
  kick: Float32Array;
  snare: Float32Array;
  hat: Float32Array;
  openHat: Float32Array;
  shaker: Float32Array;
}

function createKit(): Kit {
  const hiss = (seconds: number, decay: number, center: number, seed: number): Float32Array => {
    const noise = createNoise(seed);
    const filter = createBandpass(1.1);
    return render(seconds, (t) => filter(noise(), center) * Math.exp(-t / decay));
  };
  const kickPhase = createOscillator("sine");
  const snareTone = createOscillator("triangle");
  const snareNoise = createNoise(71);
  const snareFilter = createBandpass(0.9);
  return {
    kick: render(0.32, (t) => Math.tanh(kickPhase(46 + 150 * Math.exp(-t * 38)) * 1.6) * pluckEnvelope(t, 0.001, 0.1)),
    snare: render(0.24, (t) => snareTone(190) * Math.exp(-t * 34) * 0.5 + snareFilter(snareNoise(), 2300) * Math.exp(-t * 19) * 1.1),
    hat: hiss(0.05, 0.012, 6800, 73),
    openHat: hiss(0.24, 0.07, 6800, 79),
    shaker: hiss(0.09, 0.025, 5200, 83),
  };
}

const bassCache = new Map<string, Float32Array>();

function bass(midi: number, seconds: number, drive: number): Float32Array {
  const key = `${midi}:${seconds.toFixed(4)}:${drive}`;
  const cached = bassCache.get(key);
  if (cached) return cached;
  const oscillator = createOscillator(drive > 2 ? "sine" : "saw");
  const filter = createLowpass();
  const hz = midiToHz(midi);
  const note = render(seconds, (t) => {
    const glide = drive > 2 ? 1 + 0.7 * Math.exp(-t * 40) : 1;
    return Math.tanh(filter(oscillator(hz * glide), drive > 2 ? 900 : 260 + 900 * Math.exp(-t * 14)) * drive) * Math.min(1, t * 300, (seconds - t) * 60);
  });
  bassCache.set(key, note);
  return note;
}

/** Soft sustained triad under the loop. */
function pad(mix: StereoMix, notes: readonly number[], fromSec: number, seconds: number, gain: number): void {
  notes.forEach((midi, index) => {
    const [a, b] = [createOscillator("saw"), createOscillator("saw", 0.4)];
    const filter = createLowpass();
    const hz = midiToHz(midi);
    const voice = render(seconds, (t) => filter((a(hz * 0.997) + b(hz * 1.003)) * 0.5, 750) * Math.min(1, t * 5, (seconds - t) * 8));
    mix.add(voice, fromSec, gain, (index - 1) * 0.6);
  });
}

const ARP_PATTERN = [0, 2, 4, 3, 1, 4, 2, 5, 0, 3, 4, 2, 5, 4, 3, 1];
const COWBELL_PATTERN = [0, -1, 0, 3, -1, 2, -1, 0, 4, -1, 3, -1, 2, 0, -1, 1];
const MARIMBA_PATTERN = [0, 2, 1, 3, 0, 2, 4, 1, 0, 3, 1, 4, 2, 0, 3, 5];

/** Writes one bed into `mix`, section by section. */
export function writeMusic(mix: StereoMix, identity: AudioIdentity, sections: readonly Section[], bank: SoundBank): void {
  const { music, root } = identity;
  if (music === "none") return;
  const kit = createKit();
  const beatSec = 60 / identity.bpm;
  const stepSec = beatSec / 4;
  const barSec = beatSec * BEATS_PER_BAR;

  for (const { fromSec, toSec, intensity } of sections) {
    const steps = Math.floor((toSec - fromSec) / stepSec);
    for (let step = 0; step < steps; step += 1) {
      const at = fromSec + step * stepSec;
      const bar = Math.floor(step / 16);
      const slot = step % 16;
      const chordRoot = root + (chordAt(bar)[0] ?? 0);
      const bassNote = chordRoot - 24 < 28 ? chordRoot - 12 : chordRoot - 24;
      const isLastBeatOfPhrase = bar % 4 === 3 && slot >= 12;

      switch (music) {
        case "arcade": {
          mix.add(bank.get("pluck", chordNote(root + 12, bar, ARP_PATTERN[slot] ?? 0)), at, 0.2, step % 2 ? 0.35 : -0.35);
          if (slot % 4 === 0) mix.add(kit.kick, at, 0.62);
          if (slot % 2 === 0) mix.add(bass(bassNote, stepSec * 1.7, 1.5), at, slot % 4 === 0 ? 0.2 : 0.3);
          if (intensity > 0.45 && slot % 8 === 4) mix.add(kit.snare, at, 0.36);
          if (intensity > 0.45 && slot % 4 === 2) mix.add(kit.openHat, at, 0.16, 0.2);
          if (intensity > 0.8) mix.add(kit.hat, at, 0.1, -0.25);
          if (intensity > 0.8 && isLastBeatOfPhrase) mix.add(kit.snare, at, 0.2 + (slot - 12) * 0.05);
          if (slot === 0 && intensity > 0.6) pad(mix, chordAt(bar).map((semitone) => root + semitone), at, Math.min(barSec, toSec - at), 0.075);
          break;
        }
        case "phonk": {
          const cowbell = COWBELL_PATTERN[slot] ?? -1;
          if (cowbell >= 0 && intensity > 0.3) mix.add(bank.get("cowbell-lead", chordNote(root + 12, bar, cowbell)), at, 0.27, 0.15);
          if (slot === 0 || slot === 6 || slot === 10) mix.add(bass(bassNote, stepSec * (slot === 0 ? 5 : 3.2), 4), at, 0.5);
          if (slot === 0 || slot === 6 || slot === 10) mix.add(kit.kick, at, 0.7);
          if (slot === 8) mix.add(kit.snare, at, 0.55);
          if (slot % 2 === 0 || (intensity > 0.7 && isLastBeatOfPhrase)) mix.add(kit.hat, at, 0.17, 0.25);
          break;
        }
        case "marimba": {
          mix.add(bank.get("marimba", chordNote(root + 12, bar, MARIMBA_PATTERN[slot] ?? 0)), at, slot % 4 === 0 ? 0.3 : 0.21, step % 2 ? 0.4 : -0.4);
          if (slot % 8 === 0) mix.add(bass(bassNote, stepSec * 3, 1.2), at, 0.26);
          if (slot % 8 === 0) mix.add(kit.kick, at, 0.42);
          if (intensity > 0.45) mix.add(kit.shaker, at, slot % 4 === 2 ? 0.16 : 0.07, 0.3);
          if (intensity > 0.7 && slot % 8 === 4) mix.add(bank.get("clack"), at, 0.16, -0.3);
          break;
        }
        case "suspense": {
          if (slot % 2 === 0) mix.add(bass(bassNote + (slot % 8 === 6 ? 12 : 0), stepSec * 0.9, 1.8), at, 0.3);
          if (slot % 4 === 0) mix.add(bank.get("tick"), at, 0.18, slot % 8 === 0 ? -0.4 : 0.4);
          if (slot === 0 || (intensity > 0.6 && slot === 10)) mix.add(bank.get("thud"), at, 0.5);
          if (intensity > 0.5 && slot % 2 === 1) mix.add(bank.get("string", chordNote(root, bar, ARP_PATTERN[slot] ?? 0)), at, 0.16, 0.3);
          if (slot === 0) pad(mix, chordAt(bar).map((semitone) => root - 12 + semitone), at, Math.min(barSec, toSec - at), 0.1);
          break;
        }
      }
    }
  }
}

/** Bar number playing at an instant, so event pitches follow the chords. */
export function barAt(sections: readonly Section[], timeSec: number, bpm: number): number {
  const section = sections.findLast((candidate) => candidate.fromSec <= timeSec);
  if (!section) return 0;
  return Math.floor((timeSec - section.fromSec) / ((60 / bpm) * BEATS_PER_BAR));
}

/** Low-pass and gain automation applied to the finished bed. */
export function automate(mix: StereoMix, gainAt: (timeSec: number) => number, cutoffAt: (timeSec: number) => number): void {
  for (const channel of [mix.left, mix.right]) {
    const filter = createLowpass();
    let gain = 1;
    let cutoff = 18_000;
    for (let i = 0; i < channel.length; i += 1) {
      if (i % 64 === 0) {
        gain = gainAt(i / SAMPLE_RATE);
        cutoff = cutoffAt(i / SAMPLE_RATE);
      }
      channel[i] = filter(channel[i] ?? 0, cutoff) * gain;
    }
  }
}
