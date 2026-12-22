import { clamp, type SimEvent } from "@sve/core";
import { buildTimeline, cameraAt, type Direction, type Timeline } from "@sve/director";
import { drawBackdrop, type Ctx, type SpriteBank } from "@sve/render";
import type { Skin } from "@sve/skins";
import type { z } from "zod";
import type { FormatDefinition, FormatUses, SimulationResult, VideoMetadata } from "./contract";
import { clockEvents, drawClock, type ClockStyle } from "./clock";
import { applyCamera, drawCaption, drawRewind, drawSpotlight } from "./overlays";
import type { VideoSpec } from "./spec";

/** A simulated and directed video, ready to draw frame by frame. */
export interface Session {
  result: SimulationResult;
  events: readonly SimEvent[];
  direction: Direction;
  timeline: Timeline;
  metadata: VideoMetadata;
  assets: string[];
  draw(ctx: Ctx, sprites: SpriteBank, videoSec: number): void;
}

/** The part of a spec that shapes a run. */
export type RunOptions = Pick<VideoSpec, "params" | "seed" | "coldOpen" | "clock">;

const DEFAULT_CLOCK_Y = 84;

/** Outcome of simulating one candidate seed. */
export interface SeedReport {
  seed: string;
  score: number;
  videoSec: number;
  /** Index into `contenders`; null when nobody won. */
  winner: number | null;
  stats: SimulationResult["stats"];
}

/** A format with its generics sealed, so different formats share one registry. */
export interface FormatHandle {
  id: string;
  name: string;
  summary: string;
  references: readonly string[];
  factions: { min: number; max: number };
  uses: FormatUses;
  /** Source of the parameter forms in the Studio. */
  paramsSchema: z.ZodType;
  /** Clock shown when a spec does not choose one. */
  defaultClock: ClockStyle;
  /** Names that a seed can be searched for as winner; empty when the rules leave no choice. */
  contenders(run: Pick<RunOptions, "params">, skin: Skin): string[];
  evaluate(run: RunOptions, skin: Skin): SeedReport;
  open(run: RunOptions, skin: Skin): Session;
}

export function sealFormat<TParams extends object, TResult extends SimulationResult>(
  format: FormatDefinition<TParams, TResult>,
): FormatHandle {
  const defaultClock = format.clock?.style ?? "none";
  let lastOpened: { key: string; result: TResult } | undefined;
  /** Text and colors never reach a simulation, so an editor reopens the same run while they change. */
  const simulateOnce: typeof format.simulate = (params, seed, skin) => {
    const key = JSON.stringify([params, seed, skin.factions, skin.audio.song]);
    if (lastOpened?.key !== key) lastOpened = { key, result: format.simulate(params, seed, skin) };
    return lastOpened.result;
  };

  const prepare = ({ params, seed, coldOpen, clock }: RunOptions, skin: Skin, simulate = format.simulate) => {
    const count = skin.factions.length;
    if (count < format.factions.min || count > format.factions.max) {
      throw new Error(
        `Format "${format.id}" needs ${format.factions.min}-${format.factions.max} factions; skin "${skin.id}" has ${count}`,
      );
    }
    const parsed = format.paramsSchema.parse(params);
    const result = simulate(parsed, seed, skin);
    const direction = format.direct(result, skin);
    if (!coldOpen) delete direction.coldOpen;
    const clockStyle = clock ?? defaultClock;
    const events = clockStyle === "none" ? result.events : [...result.events, ...clockEvents(result)].sort((a, b) => a.timeSec - b.timeSec);
    if (clockStyle !== "none") direction.shake = { clock: 5, ...direction.shake };
    return { parsed, result, events, clockStyle, direction, timeline: buildTimeline(result.durationSec, direction) };
  };

  return {
    id: format.id,
    name: format.name,
    summary: format.summary,
    references: format.references,
    factions: format.factions,
    uses: format.uses,
    paramsSchema: format.paramsSchema,
    defaultClock,
    contenders: ({ params }, skin) => format.contenders?.(format.paramsSchema.parse(params), skin) ?? [],
    evaluate(run, skin) {
      const { result, timeline } = prepare(run, skin);
      return { seed: run.seed, score: format.score(result), videoSec: timeline.durationSec, winner: result.winner, stats: result.stats };
    },
    open(run, skin) {
      const { parsed, result, events, clockStyle, direction, timeline } = prepare(run, skin, simulateOnce);
      return {
        result,
        events,
        direction,
        timeline,
        metadata: format.describe(result, skin),
        assets: format.assets?.(parsed) ?? [],
        draw(ctx, sprites, videoSec) {
          const { phase, simSec, phaseProgress } = timeline.locate(videoSec);
          const camera = cameraAt(timeline, direction, events, format.stage, videoSec);
          const scene = { ctx, result, skin, sprites, camera, phase, simSec, videoSec };
          drawBackdrop(ctx, skin.theme);
          ctx.save();
          if (format.clip) {
            const { x, y, width, height } = format.stage;
            ctx.beginPath();
            ctx.roundRect(x, y, width, height, 24);
            ctx.clip();
          }
          ctx.save();
          applyCamera(ctx, camera, format.stage);
          format.drawWorld(scene);
          ctx.restore();
          drawSpotlight(ctx, camera, format.stage);
          ctx.restore();
          ctx.save();
          // Without a clipped arena the zoomed world would run under the title.
          if (!format.clip) ctx.globalAlpha = 1 - clamp((camera.zoom - 1.05) * 5, 0, 1);
          format.drawHud(scene);
          if (phase === "main") drawClock(ctx, clockStyle, result, skin.theme, format.clock?.y ?? DEFAULT_CLOCK_Y, simSec);
          ctx.restore();
          if (phase === "rewind") drawRewind(ctx, phaseProgress, videoSec);
          drawCaption(ctx, camera, format.stage, skin.theme);
        },
      };
    },
  };
}
