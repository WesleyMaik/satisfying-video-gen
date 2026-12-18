# AGENTS.md

AI-native programmatic satisfying vertical video engine. Working name:
`satisfying-video-engine` (rename pending). Built and maintained by agents
under Wesley's direction, git-native.

## Stack

- Node.js >= 22, TypeScript strict, Turborepo + npm workspaces.
- Remotion for compositions/rendering. Simulation and audio are pure
  TypeScript packages, decoupled from the renderer.
- All code in English. TSDoc on public APIs. No irrelevant comments.
- SOLID at format boundaries, DRY across engines, KISS/YAGNI everywhere:
  a package is created only when a second real consumer exists.

## Layout

- `packages/core` — seeded RNG, math, simulation event vocabulary.
- `packages/sim` — deterministic 2D agents, spatial hash collisions.
- `packages/audio` — procedural SFX/ambience synthesis, WAV encoding.
- `packages/formats` — format rules + the skin system (see `docs/skins.md`).
- `packages/render` — canvas drawing: neon arena, agents, HUD.
- `apps/studio` — Remotion compositions.
- `apps/cli` — `formats`, `skins`, `mine` (seed mining), `simulate` (summary + audio).

## Core principles

1. Simulate first, render later. Simulation is deterministic per seed and
   emits an event log; video, HUD and audio consume the same timeline.
2. Duration and drama come from seed mining, never from faking outcomes.
3. Skins are customization, not lock-in: any format runs with any compatible
   skin. Themes referencing real people or third-party IP must set
   `requiresRightsReview: true` and carry license/source metadata for assets.
4. Replicate reference mechanics faithfully; do not invent abstract
   minigames viewers cannot parse. Glossy lit balls, emoji characters,
   bezier ease-out camera moves, no on-screen effect labels.
5. No third-party music. Audio is synthesized or licensed samples only.
6. Renders and generated audio stay out of git; seeds + params reproduce them.
7. Audio masters respect the true-peak ceiling in `packages/audio`
   (`TRUE_PEAK_CEILING`); verify encoded previews measure ≤ ~-1 dBTP, not
   just sample peak, before delivering.

## Commands

Turborepo telemetry is disabled in the root scripts; no Vercel account,
remote cache or network access is required to build this project.

```sh
npm install
npm run build        # turbo build, packages in dependency order
npm run typecheck
npm test
npm run cli -- skins
npm run cli -- mine --format swarm --skin elemental-neon --candidates 40 --target 60
npm run cli -- simulate --format merge --seed merge-elemental-neon-32 --out out
npm run cli -- qa --contact-sheets out/qa-contact out/*-mastered.mp4
npm run studio
npm run render:preview
```

## Conventions

- Atomic commits per deliverable; one branch per format or feature.
- New format = new module in `packages/formats` behind the same pattern:
  params schema, `simulate`, scoring, metadata, composition, audio mapping.
- Verify before claiming: typecheck, tests, and a rendered frame or clip.
