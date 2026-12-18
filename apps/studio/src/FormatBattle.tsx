import {
  createBuiltinSkinRegistry,
  simulateMerge,
  simulateOrb,
  simulateTerritory,
} from "@sve/formats";
import {
  DIRECTOR_TEASER_SEC,
  drawDirectorOverlay,
  drawMergeFrame,
  drawOrbFrame,
  drawTerritoryFrame,
} from "@sve/render";
import { useEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

/** Format identifiers with a Remotion composition in this studio. */
export type StudioFormatId = "merge" | "orb" | "territory";

/**
 * Props selecting which battle to render: a format, a skin and a seed.
 * The same props always produce the same video.
 */
export type FormatBattleProps = {
  format: StudioFormatId;
  skinId: string;
  seed: string;
};

/**
 * Runs the simulation for a format once. Shared by the composition (with
 * snapshots) and metadata calculation (without) so duration always matches.
 */
export function simulateFormat(format: StudioFormatId, skinId: string, seed: string, snapshots: boolean) {
  switch (format) {
    case "merge":
      return simulateMerge({ skinId }, seed, snapshots);
    case "orb":
      return simulateOrb({ skinId }, seed, snapshots);
    case "territory":
      return simulateTerritory({ skinId }, seed, snapshots);
  }
}

/**
 * Remotion composition for the merge, orb arena and territory formats.
 * Simulation runs once, memoized; each frame draws the precomputed
 * snapshot for its timestamp.
 */
export const FormatBattle: React.FC<FormatBattleProps> = ({ format, skinId, seed }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { skin, result } = useMemo(() => {
    const registry = createBuiltinSkinRegistry();
    const activeSkin = registry.get(skinId);
    return {
      skin: activeSkin,
      result: simulateFormat(format, activeSkin.id, seed, true),
    };
  }, [format, skinId, seed]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const videoTimeSec = frame / fps;
    const size = { width, height };
    const victory = [...result.events].reverse().find((event) => event.type === "victory");
    const climaxSec = Math.max(1.4, (victory?.timeSec ?? result.durationSec - 2.5) - 0.35);
    const caption =
      format === "merge"
        ? "ONE MERGE\nFROM PLANET?!"
        : format === "orb"
          ? "LAST ORB\nSTANDING?!"
          : "PHOTO FINISH?!";
    const drawAt = (timeSec: number): void => {
      if (format === "merge") {
        drawMergeFrame(ctx, result as ReturnType<typeof simulateMerge>, skin, timeSec, size);
      } else if (format === "orb") {
        drawOrbFrame(ctx, result as ReturnType<typeof simulateOrb>, skin, timeSec, size);
      } else {
        drawTerritoryFrame(ctx, result as ReturnType<typeof simulateTerritory>, skin, timeSec, size);
      }
    };
    if (videoTimeSec < 1.45) {
      drawAt(climaxSec);
      drawDirectorOverlay(ctx, skin, size, caption, "teaser", videoTimeSec / 1.45);
    } else if (videoTimeSec < DIRECTOR_TEASER_SEC) {
      const progress = (videoTimeSec - 1.45) / (DIRECTOR_TEASER_SEC - 1.45);
      drawAt(climaxSec + (1.4 - climaxSec) * progress);
      drawDirectorOverlay(ctx, skin, size, caption, "rewind", progress);
    } else {
      drawAt(videoTimeSec - DIRECTOR_TEASER_SEC);
    }
  }, [frame, fps, width, height, result, skin, format]);

  return (
    <AbsoluteFill style={{ backgroundColor: skin.palette.background }}>
      <canvas ref={canvasRef} width={width} height={height} />
    </AbsoluteFill>
  );
};
