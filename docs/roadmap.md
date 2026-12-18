# Roadmap

Format backlog from the 12 reference reels, grouped by shared engine.
Status: `[x]` done, `[~]` in progress, `[ ]` planned.

## Engines and formats

- [x] Swarm conversion — elemental RPS, classic RPS (skins ready; smooth occasional camera, B+C elemental audio approved for now)
- [x] Merge evolution ladder (house → planet tiers) with neon container
- [x] Orb arena elimination (score, trails, announced eliminations, shrinking arena)
- [x] Territory paint battle with power-ups (speed, splash, paint bomb)
- [x] Radial springs escalation (+2 springs per lap)
- [x] Flag color-breakdown guess (fictional flags, particle pour)
- [x] Odd-one-out grid puzzle (countdown die, 3 rounds)
- [x] Exponential floor race (1 red ×10 per floor vs orange)
- [x] Maze hunter / last alive (BFS pathfinding, rising water)
- [x] Math formula race (slowest lane wins late, slow-mo zoom finish)
- [ ] Voxel assembly reveal (Three.js)
- [ ] Narrated explainer (script, TTS, kinetic captions) — separate pipeline

## Platform

- [x] Turborepo foundation, deterministic simulation, seed mining
- [x] Skin system with per-skin audio identity
- [x] Procedural audio stem from event log
- [ ] Render pipeline command (video + audio mux + QA checks)
- [ ] Batch generation with theme calendar and metadata export
- [x] Event-driven melody: collisions/merges advance an original chiptune
  lead motif over the synthesized backing track ("guess the song" retention
  hook; a recognizable licensed theme would need rights clearance first)
- [x] Loudness/true-peak QA gate with frame contact sheets (`cli qa`)
- [ ] Remote rendering (Remotion Lambda) for production batches
