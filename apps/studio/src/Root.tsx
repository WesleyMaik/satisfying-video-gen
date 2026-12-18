import { createBuiltinSkinRegistry, simulateSwarm } from "@sve/formats";
import { Composition } from "remotion";
import { SwarmBattle, type SwarmBattleProps } from "./SwarmBattle";

const FPS = 30;

/**
 * Registers every format composition. Duration is derived from the actual
 * simulation for the chosen seed, so the timeline always ends right after
 * the victory moment.
 */
export const Root: React.FC = () => {
  return (
    <Composition
      id="SwarmBattle"
      component={SwarmBattle}
      width={1080}
      height={1920}
      fps={FPS}
      durationInFrames={60 * FPS}
      defaultProps={{ skinId: "elemental-neon", seed: "elemental-neon-21", agentsPerFaction: 60 }}
      calculateMetadata={({ props }: { props: SwarmBattleProps }) => {
        const skin = createBuiltinSkinRegistry().get(props.skinId);
        const result = simulateSwarm(
          { skinId: skin.id, agentsPerFaction: props.agentsPerFaction },
          props.seed,
          false,
        );
        return { durationInFrames: Math.ceil(result.durationSec * FPS) };
      }}
    />
  );
};
