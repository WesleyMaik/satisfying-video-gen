import type { Timeline } from "./timeline";

/** Edit moments the soundtrack reacts to, in video time. */
export interface Cue {
  type: "hook" | "rewind" | "tension" | "push";
  fromSec: number;
  toSec: number;
}

/** Extracts what the edit does, so sound follows picture without knowing formats. */
export function cuesOf(timeline: Timeline): Cue[] {
  const cues: Cue[] = [];
  if (timeline.coldOpen) {
    const { holdSec } = timeline.coldOpen;
    cues.push({ type: "hook", fromSec: 0, toSec: holdSec });
    cues.push({ type: "rewind", fromSec: holdSec, toSec: timeline.mainStartSec });
  }
  for (const beat of timeline.beats) {
    if (!beat.tension && (beat.zoom ?? 1) <= 1.2) continue;
    cues.push({
      type: beat.tension ? "tension" : "push",
      fromSec: timeline.videoTimeOf(beat.fromSec),
      toSec: timeline.videoTimeOf(beat.toSec),
    });
  }
  return cues.sort((a, b) => a.fromSec - b.fromSec);
}
