import { createBuiltinSkinRegistry, simulateSwarm } from "@sve/formats";
import { Composition } from "remotion";
import { FormatBattle, simulateFormat, type FormatBattleProps } from "./FormatBattle";
import { SwarmBattle, type SwarmBattleProps } from "./SwarmBattle";

const FPS = 30;

/**
 * Registers every format composition. Duration is derived from the actual
 * simulation for the chosen seed, so the timeline always ends right after
 * the victory moment.
 */
export const Root: React.FC = () => {
  return (
    <>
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
          return { durationInFrames: Math.ceil((result.durationSec + 2.2) * FPS) };
        }}
      />
      <Composition
        id="MergeLadder"
        component={FormatBattle}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={60 * FPS}
        defaultProps={{ format: "merge", skinId: "elemental-neon", seed: "merge-test-11" } as FormatBattleProps}
        calculateMetadata={({ props }: { props: FormatBattleProps }) => {
          const result = simulateFormat("merge", props.skinId, props.seed, false);
          return { durationInFrames: Math.ceil((result.durationSec + 2.2) * FPS) };
        }}
      />
      <Composition
        id="OrbArena"
        component={FormatBattle}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={60 * FPS}
        defaultProps={{ format: "orb", skinId: "world-leaders", seed: "orb-test-0" } as FormatBattleProps}
        calculateMetadata={({ props }: { props: FormatBattleProps }) => {
          const result = simulateFormat("orb", props.skinId, props.seed, false);
          return { durationInFrames: Math.ceil((result.durationSec + 2.2) * FPS) };
        }}
      />
      <Composition
        id="TerritoryPaint"
        component={FormatBattle}
        width={1080}
        height={1920}
        fps={FPS}
        durationInFrames={60 * FPS}
        defaultProps={{ format: "territory", skinId: "elemental-neon", seed: "territory-test-3" } as FormatBattleProps}
        calculateMetadata={({ props }: { props: FormatBattleProps }) => {
          const result = simulateFormat("territory", props.skinId, props.seed, false);
          return { durationInFrames: Math.ceil((result.durationSec + 2.2) * FPS) };
        }}
      />
      {(
        [
          ["RadialSprings", "springs", "elemental-neon", "springs-test-0"],
          ["FlagGuess", "flag", "elemental-neon", "flag-test-0"],
          ["DicePuzzle", "dice", "elemental-neon", "dice-test-0"],
          ["ExponentialRace", "exponential", "elemental-neon", "exponential-test-0"],
          ["MazeHunter", "maze", "meme-arena", "maze-test-7"],
          ["MathRace", "mathrace", "elemental-neon", "mathrace-test-6"],
        ] as const
      ).map(([id, format, skinId, seed]) => (
        <Composition
          key={id}
          id={id}
          component={FormatBattle}
          width={1080}
          height={1920}
          fps={FPS}
          durationInFrames={60 * FPS}
          defaultProps={{ format, skinId, seed } as FormatBattleProps}
          calculateMetadata={({ props }: { props: FormatBattleProps }) => {
            const result = simulateFormat(format, props.skinId, props.seed, false);
            return { durationInFrames: Math.ceil((result.durationSec + 2.2) * FPS) };
          }}
        />
      ))}
    </>
  );
};
