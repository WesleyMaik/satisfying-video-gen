import { createBuiltinSkinRegistry, simulateSwarm } from "@sve/formats";
import { drawSwarmFrame } from "@sve/render";
import { useEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Props selecting which battle to render: a skin, a seed and swarm size.
 * The same props always produce the same video.
 */
export type SwarmBattleProps = {
  skinId: string;
  seed: string;
  agentsPerFaction: number;
};

/**
 * Remotion composition for the swarm battle format. Simulation runs once,
 * memoized; each frame draws the precomputed snapshot for its timestamp.
 */
export const SwarmBattle: React.FC<SwarmBattleProps> = ({ skinId, seed, agentsPerFaction }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { skin, result } = useMemo(() => {
    const registry = createBuiltinSkinRegistry();
    const activeSkin = registry.get(skinId);
    return {
      skin: activeSkin,
      result: simulateSwarm({ skinId: activeSkin.id, agentsPerFaction }, seed, true),
    };
  }, [skinId, seed, agentsPerFaction]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawSwarmFrame(ctx, result, skin, frame / fps, { width, height });
  }, [frame, fps, width, height, result, skin]);

  return (
    <AbsoluteFill style={{ backgroundColor: skin.palette.background }}>
      <canvas ref={canvasRef} width={width} height={height} />
    </AbsoluteFill>
  );
};
