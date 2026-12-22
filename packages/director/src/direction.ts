import type { Vec2 } from "@sve/core";

/** A caption line; text between asterisks is drawn in the accent color. */
export interface Caption {
  text: string;
  sub?: string;
}

/**
 * One directed moment, expressed in simulation time. Formats return these as
 * data; the director decides the resulting speed curve and camera path.
 */
export interface Beat {
  /** Simulation window the beat covers. */
  fromSec: number;
  toSec: number;
  /** Playback speed inside the window; 1 leaves time untouched. */
  speed?: number;
  /** Full stop, in video seconds, inserted at `freezeAtSec` (default `fromSec`). */
  freezeSec?: number;
  freezeAtSec?: number;
  /** Camera zoom at the peak of the beat. */
  zoom?: number;
  /** Subject followed while zoomed, as a function of simulation time. */
  focus?: (simSec: number) => Vec2;
  /** Darkness in [0, 1] around the subject. */
  spotlight?: number;
  caption?: Caption;
  /** Drives tension audio: ducked music, heartbeat, riser and impact. */
  tension?: boolean;
}

/** Cold open: a glimpse of the climax before rewinding to the start. */
export interface ColdOpen {
  atSec: number;
  /** Seconds of video the glimpse lasts. */
  holdSec: number;
  zoom: number;
  focus: (simSec: number) => Vec2;
  caption: Caption;
  rewindCaption: Caption;
}

export interface Direction {
  beats: Beat[];
  coldOpen?: ColdOpen;
  /** Event types that shake the camera, with their strength in pixels. */
  shake?: Partial<Record<string, number>>;
}
