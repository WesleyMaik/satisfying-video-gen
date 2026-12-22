import type { SimEvent } from "@sve/core";
import type { CameraState, Direction, Phase, Stage } from "@sve/director";
import type { Ctx, SpriteBank } from "@sve/render";
import type { Skin } from "@sve/skins";
import type { z } from "zod";
import type { ClockStyle } from "./clock";

/** What every simulation reports, whatever its rules are. */
export interface SimulationResult {
  /** Simulated length, including the celebration tail. */
  durationSec: number;
  /** Instant the outcome became certain. */
  decidedSec: number;
  /** Time limit of the rules, when the clock itself can end the run. */
  limitSec?: number;
  events: SimEvent[];
  /** Index of the winning faction or lane; null when undecided or a puzzle. */
  winner: number | null;
  /** Facts for scoring, metadata and logs. */
  stats: Record<string, number | string | boolean | null>;
}

/** Everything a scene may use to draw one instant. */
export interface Scene<TResult> {
  ctx: Ctx;
  result: TResult;
  skin: Skin;
  sprites: SpriteBank;
  camera: CameraState;
  phase: Phase;
  simSec: number;
  videoSec: number;
}

export interface VideoMetadata {
  title: string;
  description: string;
  hashtags: string[];
}

/**
 * One video format: rules, drama score, direction and drawing. Adding a
 * format means implementing this and registering it; nothing else changes.
 */
export interface FormatDefinition<TParams extends object, TResult extends SimulationResult> {
  id: string;
  name: string;
  /** Reel ids in `docs/references.md` this format replicates. */
  references: readonly string[];
  /** How many skin factions the rules support. */
  factions: { min: number; max: number };
  paramsSchema: z.ZodType<TParams>;
  /** Region the camera frames. */
  stage: Stage;
  /** Clock shown unless the spec chooses another, and its height on screen. */
  clock?: { style?: ClockStyle; y: number };
  /** Clips the world to the stage, for formats with a bordered arena. */
  clip?: boolean;
  /** Must be deterministic: same params, seed and skin size, same result. */
  simulate(params: TParams, seed: string, skin: Skin): TResult;
  /** Higher is more watchable; -Infinity rejects the seed. */
  score(result: TResult): number;
  direct(result: TResult, skin: Skin): Direction;
  /** Drawn under the camera transform. */
  drawWorld(scene: Scene<TResult>): void;
  /** Drawn on top, unaffected by the camera. */
  drawHud(scene: Scene<TResult>): void;
  /** Extra sprite paths to preload, relative to `assets/`. */
  assets?(params: TParams): string[];
  describe(result: TResult, skin: Skin): VideoMetadata;
}

/** Identity helper that infers the generics of a definition. */
export function defineFormat<TParams extends object, TResult extends SimulationResult>(
  definition: FormatDefinition<TParams, TResult>,
): FormatDefinition<TParams, TResult> {
  return definition;
}
