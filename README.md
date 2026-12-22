# Satisfying Video Engine (working name)

Generates finished vertical videos of satisfying simulations, with hook,
camera direction, sound effects, music and posting text.

```sh
npm install
npm run cli -- render brazil-argentina-territory
```

The result is `brazil-argentina-territory.mp4` in
`out/videos/<date>_<time>/`, one folder per run (1080x1920, 60 fps, about
-14 LUFS) and a `.txt` with title, description and hashtags. Requires Node 22
and `ffmpeg` on the path.

## Make your own

1. Copy a file in `specs/videos/` and change `skin` or `seed`.
2. `npm run cli -- mine <id>` ranks seeds by drama; put the best one in the spec.
3. `npm run cli -- sheet <id>` writes a contact sheet to `out/sheets/`.
4. `npm run cli -- render <id>` renders and checks the video.

`npm run studio` opens the composition in Remotion Studio. `npm run cli -- render --all`
renders everything.

## Studio

`npm run app` opens a local editor at http://localhost:5273: create a video,
find seeds, change parameters, text, skin and sound, upload characters and
sound effects, preview with audio and render. It reads and writes the same
`specs/videos/` and `skins/` files as the CLI. A video that cannot be published
yet (no ending, or outside 30 to 60 seconds) stays in `out/.studio/drafts/`.

## Formats

| Id | Game |
| --- | --- |
| `swarm` | three crowds convert each other until one is left |
| `strings` | balls hang from strings and cut each other's |
| `territory` | two balls paint a board with power-ups |
| `mathrace` | formulas or multipliers race through breaking floors |
| `merge` | equal balls merge up a ladder |
| `evolve` | a character evolves through seven forms in a flask |
| `springs` | an egg adds two springs per round trip |
| `flag` | colors pour into a flag to guess |
| `dice` | one die in the grid counts down |
| `maze` | racers flee a flood toward a knife |
| `grove` | a pendulum plays a tune and grows an island |
| `voxel` | a rolling clump of cubes becomes an animal |

Start with [AGENTS.md](AGENTS.md); details live in [docs](docs/architecture.md)
and [specs](specs/README.md).
