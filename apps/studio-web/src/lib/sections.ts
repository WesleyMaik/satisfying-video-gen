import { cuesOf } from "@sve/director";
import type { Session } from "@sve/formats";

export type SectionKind = "hook" | "rewind" | "action" | "push" | "tension" | "finale";

export interface Section {
  kind: SectionKind;
  fromSec: number;
  toSec: number;
}

/** Slices too short to see or click join their neighbor. */
const MIN_SECTION_SEC = 0.25;

/** The edit as consecutive blocks, read from the timeline and the director's cues. */
export function sectionsOf({ timeline, result }: Pick<Session, "timeline" | "result">): Section[] {
  const { durationSec } = timeline;
  const finaleSec = result.winner === null && result.decidedSec <= 0 ? durationSec : timeline.videoTimeOf(result.decidedSec);
  const sections: Section[] = [];
  let cursor = 0;
  const add = (kind: SectionKind, toSec: number): void => {
    const end = Math.min(toSec, durationSec);
    if (end - cursor < MIN_SECTION_SEC) return;
    sections.push({ kind, fromSec: cursor, toSec: end });
    cursor = end;
  };
  for (const cue of cuesOf(timeline)) {
    add(cue.fromSec >= finaleSec ? "finale" : "action", cue.fromSec);
    add(cue.type, cue.toSec);
  }
  add("action", finaleSec);
  add("finale", durationSec);
  const last = sections.at(-1);
  if (last) last.toSec = durationSec;
  return sections;
}
