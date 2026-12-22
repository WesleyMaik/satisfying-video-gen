/**
 * Moments a simulation can announce. Rendering, camera and audio all consume
 * the same log, so effects and sound are synchronized by construction.
 */
export type SimEventType =
  | "bounce"
  | "hit"
  | "convert"
  | "merge"
  | "cut"
  | "break"
  | "spawn"
  | "tick"
  | "clock"
  | "note"
  | "powerup"
  | "eliminate"
  | "milestone"
  | "reveal"
  | "victory";

/** A single timestamped moment in simulation time. */
export interface SimEvent {
  timeSec: number;
  type: SimEventType;
  /** Position in frame coordinates (1080x1920), when the event has a place. */
  x?: number;
  y?: number;
  /** Relative strength in [0, 1]; scales particles, shake and volume. */
  intensity: number;
  /** Faction or contestant that caused the event. */
  actor?: number;
  /** Faction or contestant affected by the event. */
  target?: number;
  /** Format-specific number, for example a merge tier or note index. */
  value?: number;
  /** Exact pitch, when the event plays a note of a song. */
  midi?: number;
  label?: string;
}

/** Index of the first event at or after `timeSec` in a chronological log. */
export function firstEventIndex(events: readonly SimEvent[], timeSec: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((events[middle]?.timeSec ?? Infinity) < timeSec) low = middle + 1;
    else high = middle;
  }
  return low;
}
