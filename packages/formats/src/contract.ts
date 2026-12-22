import type { SimEvent } from "@sve/core";
import type { CameraState, Direction, Phase, Stage } from "@sve/director";
import type { Ctx, SpriteBank } from "@sve/render";
import type { Faction, Skin, SkinCopy, Theme } from "@sve/skins";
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
 * The parts of a skin and spec that change a format's video. Editors offer
 * only these, so nobody tunes a character that never reaches the screen.
 */
export interface FormatUses {
  /** What the skin's factions are in this format; absent when it brings its own characters. */
  cast?: { one: string; many: string; fields: ReadonlyArray<Exclude<keyof Faction, "id">> };
  theme: ReadonlyArray<keyof Theme>;
  copy: ReadonlyArray<keyof SkinCopy>;
  /** Merges speak with one sound per ladder step, from `audio.voices`. */
  voices?: boolean;
  /** The run hits the notes of `audio.song`; names what it hits. */
  song?: { hit: string; hits: string };
  /** `direct` returns a cold open, so the spec can turn it off. */
  coldOpen?: boolean;
}

/**
 * One video format: rules, drama score, direction and drawing. Adding a
 * format means implementing this and registering it; nothing else changes.
 */
export interface FormatDefinition<TParams extends object, TResult extends SimulationResult> {
  id: string;
  name: string;
  /** One line that tells the format apart from the others. */
  summary: string;
  /** Reel ids in `docs/references.md` this format replicates. */
  references: readonly string[];
  /** How many skin factions the rules support. */
  factions: { min: number; max: number };
  uses: FormatUses;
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
  /** Who can win, by `winner` index. Absent when the rules leave no choice, so nobody searches for it. */
  contenders?(params: TParams, skin: Skin): string[];
  describe(result: TResult, skin: Skin): VideoMetadata;
}

/** `contenders` of a format where every faction may win. */
export const everyFaction = (_params: unknown, skin: Skin): string[] => skin.factions.map(({ label }) => label);

/** Identity helper that infers the generics of a definition. */
export function defineFormat<TParams extends object, TResult extends SimulationResult>(
  definition: FormatDefinition<TParams, TResult>,
): FormatDefinition<TParams, TResult> {
  return definition;
}
