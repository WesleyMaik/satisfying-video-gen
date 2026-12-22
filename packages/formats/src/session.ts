import { clamp, type SimEvent } from "@sve/core";
import { buildTimeline, cameraAt, type Direction, type Timeline } from "@sve/director";
import { drawBackdrop, type Ctx, type SpriteBank } from "@sve/render";
import type { Skin } from "@sve/skins";
import type { FormatDefinition, SimulationResult, VideoMetadata } from "./contract";
import { applyCamera, drawCaption, drawRewind, drawSpotlight } from "./overlays";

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

/** Outcome of simulating one candidate seed. */
export interface SeedReport {
  seed: string;
  score: number;
  videoSec: number;
  stats: SimulationResult["stats"];
}

/** A format with its generics sealed, so different formats share one registry. */
export interface FormatHandle {
  id: string;
  name: string;
  references: readonly string[];
  factions: { min: number; max: number };
  evaluate(params: unknown, seed: string, skin: Skin, coldOpen: boolean): SeedReport;
  open(params: unknown, seed: string, skin: Skin, coldOpen: boolean): Session;
}

export function sealFormat<TParams extends object, TResult extends SimulationResult>(
  format: FormatDefinition<TParams, TResult>,
): FormatHandle {
  const prepare = (params: unknown, seed: string, skin: Skin, coldOpen: boolean) => {
    const count = skin.factions.length;
    if (count < format.factions.min || count > format.factions.max) {
      throw new Error(
        `Format "${format.id}" needs ${format.factions.min}-${format.factions.max} factions; skin "${skin.id}" has ${count}`,
      );
    }
    const parsed = format.paramsSchema.parse(params);
    const result = format.simulate(parsed, seed, skin);
    const direction = format.direct(result, skin);
    if (!coldOpen) delete direction.coldOpen;
    return { parsed, result, direction, timeline: buildTimeline(result.durationSec, direction) };
  };

  return {
    id: format.id,
    name: format.name,
    references: format.references,
    factions: format.factions,
    evaluate(params, seed, skin, coldOpen) {
      const { result, timeline } = prepare(params, seed, skin, coldOpen);
      return { seed, score: format.score(result), videoSec: timeline.durationSec, stats: result.stats };
    },
    open(params, seed, skin, coldOpen) {
      const { parsed, result, direction, timeline } = prepare(params, seed, skin, coldOpen);
      return {
        result,
        events: result.events,
        direction,
        timeline,
        metadata: format.describe(result, skin),
        assets: format.assets?.(parsed) ?? [],
        draw(ctx, sprites, videoSec) {
          const { phase, simSec, phaseProgress } = timeline.locate(videoSec);
          const camera = cameraAt(timeline, direction, result.events, format.stage, videoSec);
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
          ctx.restore();
          if (phase === "rewind") drawRewind(ctx, phaseProgress, videoSec);
          drawCaption(ctx, camera, format.stage, skin.theme);
        },
      };
    },
  };
}
