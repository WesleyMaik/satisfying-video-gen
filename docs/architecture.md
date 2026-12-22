# Architecture

```text
spec (format + skin + seed)
  → simulate()   events + recordings, simulation time
  → direct()     beats: hook, slow motion, freeze, zoom, captions
  → timeline     maps video time to simulation time
  ├→ Video       draws world under the camera, then the HUD
  └→ soundtrack  places each event through the same timeline
  → mux → QA → out/videos/<date>_<time>/<id>.mp4 + .txt
```

Picture and sound cannot drift, because both read one timeline.

## Packages

| Package | Owns |
| --- | --- |
| `core` | seeded RNG, deterministic math, easing, event vocabulary |
| `sim` | circle physics and time-sampled recordings |
| `skins` | the skin schema and its validation |
| `render` | canvas primitives: sprites, text, effects, backdrops |
| `director` | beats to timeline, camera and audio cues |
| `formats` | the games, the format contract and the registry |
| `audio` | synthesis, music beds, mix and mastering |
| `apps/studio` | one Remotion composition that plays any spec |
| `apps/cli` | mining, sheets, rendering, QA |

Remotion is only the frame clock and encoder. Its license is free for
individuals and companies of up to three people; check it before growing.

## Add a format

1. Write `specs/formats/<id>.md` from the reference: rule, layout, pacing,
   ending.
2. Create `packages/formats/src/<id>/` with `simulate.ts`, `scene.ts` and
   `index.ts`. Implement `FormatDefinition` in `contract.ts`.
3. Record motion with `Recording`; emit events from the vocabulary in
   `packages/core/src/events.ts`. Sound comes for free.
4. Score what makes a run worth watching and return `-Infinity` for runs
   without an ending.
5. Register it in `registry.ts`, add a skin and a spec. The tests then cover
   determinism, ending and length.

Physics that would look wrong if stepped per frame (territory, voxel roll)
runs at a fixed step and is sampled by time while drawing.
