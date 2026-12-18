# Satisfying Video Engine (working name)

AI-native system that generates satisfying vertical videos programmatically:
deterministic simulations, neon canvas rendering, procedural satisfying
audio, and swappable skins (elements, classic RPS, world leaders, memes,
artists...) over shared format engines.

## Quick start

```sh
npm install
npm run build
npm run cli -- skins
npm run cli -- mine --skin elemental-neon --candidates 40 --target 60
npm run cli -- simulate --skin elemental-neon --seed elemental-neon-21 --out out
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

See `docs/skins.md` for the skin system and `docs/roadmap.md` for the format
backlog. Agent conventions live in `AGENTS.md`.
