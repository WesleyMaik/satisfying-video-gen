import type { Vec2 } from "./math.js";

/**
 * Kinds of moments a simulation can announce. Rendering and audio subscribe
 * to these instead of re-deriving meaning from raw state, which keeps visual
 * effects and sound effects synchronized by construction.
 */
export type SimEventType =
  | "collide"
  | "convert"
  | "merge"
  | "eliminate-faction"
  | "power-up"
  | "milestone"
  | "story"
  | "victory";

/**
 * A single timestamped moment inside a simulation.
 */
export interface SimEvent {
  /** Seconds from the start of the video. */
  timeSec: number;
  type: SimEventType;
  /** Faction that caused the event, when applicable. */
  factionId?: string;
  /** Faction affected by the event, when applicable. */
  targetFactionId?: string;
  /** Index-based faction reference used by simulations before skinning. */
  factionIndex?: number;
  /** Index-based target faction reference used by simulations. */
  targetFactionIndex?: number;
  /** Arena position where the event happened, when applicable. */
  position?: Vec2;
  /** Relative strength in [0, 1], used to scale effects and volume. */
  intensity: number;
  /** Optional on-screen announcement text. */
  label?: string;
  /** Optional numeric payload, for example damage dealt by a hit. */
  value?: number;
}
