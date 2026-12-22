# Direction: hooks and retention

Every format returns a `Direction`: data, in simulation time. The director
turns it into a speed curve, camera path, captions and audio cues.

| Tool | Field | Used for |
| --- | --- | --- |
| Cold open | `coldOpen` | first two seconds: a real glimpse of the climax, then a rewind |
| Slow motion | `speed` below 1 | the instant before an outcome |
| Freeze | `freezeSec`, `freezeAtSec` | the hit itself |
| Dolly zoom | `zoom` + `focus` | following one ball, eased in and out |
| Spotlight | `spotlight` | "only one left" moments |
| Caption | `caption` | a fact on screen; `*word*` takes the accent color |
| Tension | `tension` | ducked music, heartbeat, riser, impact |
| Clock | spec `clock` | countdown or progress bar; panics in the last ten seconds |
| Shake | `shake` | pixels per event type |

Helpers in `packages/formats/src/beats.ts`: `decisiveBeat` for the final blow,
`glimpse` for the cold open, `follow` and `fixed` for focus.

## Guidelines

- The hook shows the question, never the answer. Dice and voxel have no cold
  open for that reason.
- Two or three directed moments per video. More than that and none is special.
- A beat must last long enough to read its caption, about 1.2 seconds of video.
- Set `"coldOpen": false` in a spec to test a version without the hook.
- Captions state what is on screen ("ONLY 1 ROCK LEFT!"), never effect names.
