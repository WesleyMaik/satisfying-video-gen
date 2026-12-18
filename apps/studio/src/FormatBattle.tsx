import {
  createBuiltinSkinRegistry,
  simulateMerge,
  simulateOrb,
  simulateTerritory,
} from "@sve/formats";
import { drawMergeFrame, drawOrbFrame, drawTerritoryFrame } from "@sve/render";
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
    const timeSec = frame / fps;
    const size = { width, height };
    if (format === "merge") {
      drawMergeFrame(ctx, result as ReturnType<typeof simulateMerge>, skin, timeSec, size);
    } else if (format === "orb") {
      drawOrbFrame(ctx, result as ReturnType<typeof simulateOrb>, skin, timeSec, size);
    } else {
      drawTerritoryFrame(ctx, result as ReturnType<typeof simulateTerritory>, skin, timeSec, size);
    }
  }, [frame, fps, width, height, result, skin, format]);

  return (
    <AbsoluteFill style={{ backgroundColor: skin.palette.background }}>
      <canvas ref={canvasRef} width={width} height={height} />
    </AbsoluteFill>
  );
};
