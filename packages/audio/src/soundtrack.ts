import { clamp, envelope, lerp, progress, type SimEvent, type SimEventType } from "@sve/core";
import type { Cue } from "@sve/director";
import type { AudioIdentity } from "@sve/skins";
import { StereoMix } from "./dsp";
import { barAt, automate, writeMusic, type Section } from "./music";
import { chordNote, MELODIES, pentatonic } from "./harmony";
import { addReverb, master } from "./master";
import { writeSong, type SongAudio } from "./song-bed";
import { SoundBank } from "./sounds";

export interface SoundtrackInput {
  /** Events in video time, chronological. */
  events: readonly SimEvent[];
  cues: readonly Cue[];
  durationSec: number;
  identity: AudioIdentity;
  /** User samples that extend or replace built-in sounds. */
  samples?: ReadonlyMap<string, Float32Array>;
  /** Recording named by `identity.song`. */
  song?: SongAudio;
}

/** How each event type sounds unless the skin says otherwise. */
const EVENT_VOICES: Record<SimEventType, { sound: string; gain: number; minGapSec: number }> = {
  bounce: { sound: "marimba", gain: 0.5, minGapSec: 0.045 },
  hit: { sound: "thud", gain: 0.55, minGapSec: 0.05 },
  convert: { sound: "pop", gain: 0.34, minGapSec: 0.04 },
  merge: { sound: "chime", gain: 0.62, minGapSec: 0.05 },
  cut: { sound: "snap", gain: 0.42, minGapSec: 0.05 },
  break: { sound: "shatter", gain: 0.62, minGapSec: 0.07 },
  spawn: { sound: "bubble", gain: 0.3, minGapSec: 0.05 },
  tick: { sound: "tick", gain: 0.32, minGapSec: 0.04 },
  clock: { sound: "clack", gain: 0.95, minGapSec: 0.1 },
  note: { sound: "kalimba", gain: 0.62, minGapSec: 0.03 },
  powerup: { sound: "powerup", gain: 0.6, minGapSec: 0.1 },
  eliminate: { sound: "impact", gain: 0.75, minGapSec: 0.15 },
  milestone: { sound: "coin", gain: 0.5, minGapSec: 0.12 },
  reveal: { sound: "tada", gain: 0.6, minGapSec: 0.5 },
  victory: { sound: "tada", gain: 0.8, minGapSec: 1 },
};

/** Sound of a merge when neither the skin nor the spec names one. */
export const DEFAULT_MERGE_SOUND = EVENT_VOICES.merge.sound;

/** Event types that advance the public-domain melody, when one is set. */
const MELODIC: ReadonlySet<SimEventType> = new Set(["bounce", "convert", "merge", "note", "hit"]);

/** The song already plays this note; the effect only marks who hit it. */
const DOUBLED_NOTE_GAIN = 0.6;
const SONG_FADE_SEC = 1.6;

/** Splits the edit into musical sections: each payoff restarts the bar grid. */
export function sectionsOf(cues: readonly Cue[], endSec: number): Section[] {
  const rewind = cues.find((cue) => cue.type === "rewind");
  const startSec = rewind?.toSec ?? 0;
  const drops = cues.filter((cue) => cue.type === "tension" && cue.toSec < endSec - 0.5).map((cue) => cue.toSec);
  const starts = [startSec, ...drops];
  const sections: Section[] = [];
  starts.forEach((fromSec, index) => {
    const toSec = starts[index + 1] ?? endSec;
    if (index > 0) {
      sections.push({ fromSec, toSec, intensity: 1 });
      return;
    }
    // Before the first drop the arrangement builds in thirds.
    const third = (toSec - fromSec) / 3;
    [0.35, 0.6, 0.85].forEach((intensity, part) => {
      sections.push({ fromSec: fromSec + third * part, toSec: fromSec + third * (part + 1), intensity });
    });
  });
  return sections.filter((section) => section.toSec > section.fromSec);
}

function writeEvents(mix: StereoMix, input: SoundtrackInput, sections: readonly Section[], bank: SoundBank): void {
  const { events, identity } = input;
  const lastAt = new Map<SimEventType, number>();
  const { song } = identity;
  const root = song?.root ?? identity.root;
  const melody = identity.melody && !song ? MELODIES[identity.melody] : undefined;
  let melodyStep = 0;
  events.forEach((event, index) => {
    const voice = EVENT_VOICES[event.type];
    if (event.timeSec - (lastAt.get(event.type) ?? -1) < voice.minGapSec) return;
    lastAt.set(event.type, event.timeSec);
    const spoken = event.type === "merge" ? identity.voices[event.actor ?? 0] : undefined;
    const semitones = event.type === "merge" ? identity.pitches[event.actor ?? 0] : undefined;
    const sound = spoken ?? identity.sounds[event.type] ?? voice.sound;
    const pan = event.x === undefined ? 0 : clamp((event.x - 540) / 540, -1, 1) * 0.6;
    let midi: number;
    if (event.midi !== undefined) {
      midi = event.midi;
    } else if (melody && MELODIC.has(event.type)) {
      midi = melody[melodyStep % melody.length] ?? root;
      melodyStep += 1;
    } else if (event.type === "note" || event.type === "merge") {
      midi = pentatonic(root + 12, Math.round(event.value ?? 0));
    } else {
      const step = (event.actor ?? 0) * 2 + (index % 3);
      // A song has chords of its own; only its scale is known.
      midi = song ? pentatonic(root + 12, step % 5) : chordNote(root + 12, barAt(sections, event.timeSec, identity.bpm), step % 7);
    }
    mix.add(bank.get(sound, midi, semitones), event.timeSec, voice.gain * lerp(0.55, 1, event.intensity) * (event.midi === undefined ? 1 : DOUBLED_NOTE_GAIN), pan);
  });
}

function writeCues(mix: StereoMix, input: SoundtrackInput, bank: SoundBank): void {
  const { memes, song } = input.identity;
  const root = song?.root ?? input.identity.root;
  for (const cue of input.cues) {
    switch (cue.type) {
      case "hook":
        mix.add(bank.get(memes.hook ?? "impact"), 0.02, 0.85);
        for (let at = 0.55; at < cue.toSec - 0.2; at += 0.62) mix.add(bank.get("heartbeat"), at, 0.85);
        break;
      case "rewind":
        mix.add(bank.get("rewind"), cue.fromSec, 0.6);
        mix.add(bank.get("impact"), cue.toSec, 0.6);
        break;
      case "push":
        mix.add(bank.get("whoosh"), Math.max(0, cue.fromSec - 0.1), 0.4);
        break;
      case "tension": {
        const length = cue.toSec - cue.fromSec;
        mix.add(bank.get("whoosh"), Math.max(0, cue.fromSec - 0.15), 0.55);
        if (memes.spotlight) mix.add(bank.get(memes.spotlight), cue.fromSec + 0.3, 0.75);
        for (let at = 0.7; at < length - 0.4; at += lerp(0.66, 0.4, at / length)) {
          mix.add(bank.get("heartbeat"), cue.fromSec + at, 0.95);
        }
        mix.add(bank.get("riser"), cue.toSec - 1.6, 0.6);
        mix.add(bank.get("impact"), cue.toSec, 0.85);
        mix.add(bank.get("bell", root + 24), cue.toSec, 0.4);
        break;
      }
    }
  }
  for (const event of input.events) {
    const meme = event.type === "eliminate" ? memes.eliminate : event.type === "victory" ? memes.victory : undefined;
    if (meme) mix.add(bank.get(meme), event.timeSec + 0.12, 0.85);
  }
}

/** Renders the mastered soundtrack of a video from its events and edit. */
export function renderSoundtrack(input: SoundtrackInput): StereoMix {
  const { events, cues, durationSec, identity } = input;
  const bank = new SoundBank(input.samples);
  const victorySec = events.findLast((event) => event.type === "victory" || event.type === "reveal")?.timeSec ?? durationSec;
  const sections = sectionsOf(cues, victorySec);
  const tensions = cues.filter((cue) => cue.type === "tension");
  const pressureAt = (timeSec: number): number =>
    Math.max(0, ...tensions.map((cue) => envelope(timeSec, cue.fromSec - 0.1, cue.toSec + 0.02, 0.35, 0.02)));

  const music = new StereoMix(durationSec);
  if (identity.song) {
    if (!input.song) throw new Error(`The song "${identity.song.id}" is not in assets/uploads/music. Add the file or choose another music.`);
    const rewind = cues.find((cue) => cue.type === "rewind");
    writeSong(music, input.song, identity.song, { startSec: rewind?.toSec ?? 0, hookSec: rewind?.fromSec ?? 0, victorySec });
  } else writeMusic(music, identity, sections, bank);
  const fadeSec = identity.song ? Math.max(0, durationSec - SONG_FADE_SEC) : victorySec;
  const fadeEndSec = identity.song ? durationSec : victorySec + 0.25;
  automate(
    music,
    (timeSec) => lerp(1, 0.22, pressureAt(timeSec)) * (1 - progress(timeSec, fadeSec, fadeEndSec)),
    (timeSec) => lerp(18_000, 420, pressureAt(timeSec)),
  );

  const mix = new StereoMix(durationSec);
  writeEvents(mix, input, sections, bank);
  writeCues(mix, input, bank);
  if (victorySec < durationSec) {
    [0, 1, 2, 3, 4].forEach((step) => {
      mix.add(bank.get("bell", pentatonic((identity.song?.root ?? identity.root) + 12, step * 2)), victorySec + 0.1 + step * 0.09, 0.34, (step - 2) * 0.25);
    });
  }
  addReverb(mix, 0.16);
  mix.left.forEach((value, i) => (mix.left[i] = value + (music.left[i] ?? 0) * 0.72));
  mix.right.forEach((value, i) => (mix.right[i] = value + (music.right[i] ?? 0) * 0.72));

  const fadeFrom = mix.length - 0.35 * 48_000;
  for (let i = Math.max(0, Math.floor(fadeFrom)); i < mix.length; i += 1) {
    const gain = (mix.length - i) / (mix.length - fadeFrom);
    mix.left[i] = (mix.left[i] ?? 0) * gain;
    mix.right[i] = (mix.right[i] ?? 0) * gain;
  }
  master(mix);
  return mix;
}
