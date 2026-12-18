# Satisfying Video Engine (working name)

AI-native system that generates satisfying vertical videos programmatically:
deterministic simulations, neon canvas rendering, procedural satisfying
audio, and swappable skins (elements, classic RPS, world leaders, memes,
artists...) over shared format engines.

## Quick start

```sh
npm install
npm run build
npm run cli -- formats
npm run cli -- skins
npm run cli -- mine --format swarm --skin elemental-neon --candidates 40 --target 60
npm run cli -- mine --format merge --candidates 40
npm run cli -- simulate --format territory --seed territory-elemental-neon-8 --out out
npm run cli -- qa --contact-sheets out/qa-contact out/*-v2-mastered.mp4
npm run studio
```

## How it works

1. A **format** defines rules and simulates a battle from parameters + seed,
   emitting a timeline of snapshots and events.
2. **Seed mining** evaluates many battles cheaply and ranks them by duration
   (~60s target), lead changes and finish quality.
3. A **skin** dresses the format: factions, palette, copy and a complete
   audio identity. Same engine, unrelated videos.
4. **Remotion** renders the chosen battle: large faction emblems split into
   small agents, then the battle plays in a mostly static wide shot with
   occasional smooth push-ins toward an action region.
   Agents are equal-mass elastic bodies — they bounce off each other and the
   walls instead of passing through. The **audio package** synthesizes the
   soundtrack from the same event log, with conversion notes quantized to
   the skin groove and soft ticks on hard collisions. Simulation math is
   engine-deterministic, so the battle mined and scored in Node is exactly
   the battle Chromium renders.

## Formats

- `swarm` — three factions convert each other on collision until one remains.
- `merge` — balls drop into a neon circle; same tiers merge and evolve
  house → village → town → city → country → empire → planet.
- `orb` — eight orbs bounce in a shrinking circle; hard hits deal damage and
  score, eliminations are announced, last orb wins.
- `territory` — two balls paint a grid; speed/splash/paint-bomb power-ups
  swing the percentage until the buzzer.
- `springs` — an egg bounces inside a neon circle; every full lap adds
  two radial springs, so bounces get chaotic until overload.
- `flag` — three cannons shoot colored balls that fill a fictional flag;
  guess it from the color percentages before it fills.
- `dice` — 4×5 large dice all re-roll with a flip; one secretly counts
  down 6→1, comment its coordinate.
- `exponential` — 1 red multiplies ×10 per building floor against ~2,000
  orange that never grows; red overtakes around floor 5.
- `maze` — twelve runners flee a hunter through a maze as water rises.
- `mathrace` — formula lanes accumulate balls; the lane that looks slowest
  (`×5`) is engineered to overtake late, with a bezier slow-mo zoom on the
  winner at the finish.

Each format has deterministic simulation, seed mining, procedural audio from
its event log, a Remotion composition (`SwarmBattle`, `MergeLadder`,
`OrbArena`, `TerritoryPaint`, `RadialSprings`, `FlagGuess`,
`DicePuzzle`, `ExponentialRace`, `MazeHunter`, `MathRace`) and CLI
`mine`/`simulate` support. The audio master applies lookahead true-peak
limiting (4x-oversampled ceiling), so AAC previews stay at or below roughly
-1 dBTP instead of clipping between samples.

Rendered previews pass through the `qa` delivery gate (9:16, duration,
fps, integrated loudness, true-peak ceiling, optional 3x3 contact sheets);
it exits non-zero on any failure, so a clipping or off-format render cannot
ship silently.

See `docs/skins.md` for the skin system and `docs/roadmap.md` for the format
backlog. Agent conventions live in `AGENTS.md`.

## Reference fidelity

Formats replicate the reference mechanics viewers already understand —
formula lanes that accumulate balls, tubes pouring a flag, a countdown die,
springs added per lap, a maze hunter with rising water — rather than
inventing abstract minigames. Balls are glossy spheres with key light,
highlight and contact shadow; emoji glyphs carry characters; camera moves
(slow-mo zoom on a winner, push-ins) use cubic bezier ease-out with no
on-screen effect labels.
