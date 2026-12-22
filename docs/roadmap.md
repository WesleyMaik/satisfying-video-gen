# Roadmap

Done: 12 formats, 17 skins, director, soundtrack, seed mining, render and QA.

Next, in order of value:

- [ ] **Voice and captions in Portuguese** as a second language per spec.
- [ ] **Batch planner**: pick unused seeds per format and skin for a week of
      posts, and record what was published.
- [ ] **Narrated explainer** (`DfVftGtNuGr`): script, voice, 3D scenes and
      kinetic captions. A different pipeline that should reuse only the
      director and mastering.
- [ ] **More voxel animals**, each a recipe in
      `packages/formats/src/voxel/creatures.ts`.
- [ ] **Second reference for the counter race**: `DghYwQJMUKq` could not be
      downloaded (login required), so its version follows an earlier written
      analysis.

## Radar

Analyzed, not scheduled.

### Ball split mosaic reveal (`DhOp5w7yPqp`)

- **Format**: one ball drops into a steel tray and splits in two on every
  beat, 1 to 32,768. The balls pack into a mosaic that reveals a hidden picture.
- **Rule**: 15 doublings, one per hit; children spread apart, shrink and drift
  toward a cell of the grid, taking the color of the picture there.
- **Measured**: 10.3 s, 1080x1920, 30 fps, static camera, no cuts. 16 hits
  from 0.48 s to 6.70 s, gaps shrinking from 0.58 s to 0.32 s (last one 0.43 s).
  Picture readable near 5.5 s, sharp near 7 s, frozen from 7.4 s to the end.
  -15.5 LUFS, true peak +1.5 dBFS.
- **Holds attention**: "WAIT FOR IT..." plus a doubling counter from frame one,
  an accelerating rhythm, a picture that emerges before it can be named, and a
  provocative punchline. The text then turns into "SEND THIS TO A FRIEND".
- **Coverage**: needs a new format. No existing one splits bodies or reveals an
  image through them; `voxel` shares only the idea of a reveal by assembly.
- **Reuse**: director beats and hold, sound from split events, sprite loading
  for the picture, overlay text, seeded RNG. New: split tree with closed-form
  positions, fast drawing of 32,768 shaded balls, tray backdrop.
- **Open questions**: allow a 10 s video (delivery QA requires 15 to 60 s)
  or pad it with a slower build? Is the picture part of the skin or the spec?
  How much of the motion needs real collisions (the reel appears scripted)?
- **Rights**: the reel ends on a photo-like gorilla making an obscene gesture,
  source unknown. Use only pictures with `license` and `source`, never copy
  this one, and set `requiresRightsReview` for people, brands or characters.
  Avoid obscene punchlines unless the channel wants that risk. Do not reuse the
  reel's audio or the HypnoSlice mark.
