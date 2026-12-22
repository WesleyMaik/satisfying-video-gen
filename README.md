<div align="center" style="border-bottom: none">
    <h1>
        <img src="apps/studio-web/src/ui/brand.svg" alt="Satisfying Video Engine" width="160" />
        <br>
        Satisfying Simulations, Finished as Shorts
    </h1>
    <br>
    <img src="https://img.shields.io/badge/version-0.2.0-2f6bff" alt="Version 0.2.0" />
    <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/Remotion-4-0B84F3" alt="Remotion 4" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/npm-10-CB3837?logo=npm&logoColor=white" alt="npm 10" />
    <br>
    <h3>
    <br>
    One Game • One Look • One Seed • One Short Ready to Post
    </h3>
    <p align="center">
    <a href="#satisfying-studio"><b>Studio</b></a> •
    <a href="#games"><b>Games</b></a> •
    <a href="docs/architecture.md"><b>Architecture</b></a> •
    <a href="specs/README.md"><b>Specs</b></a> •
    <a href="AGENTS.md"><b>Agent rules</b></a>
    </p>
    <p align="center">
    Satisfying Video Engine turns seeded simulations into finished 30 to 60 second vertical videos (1080x1920, 60 fps): a hook that glimpses the climax, camera direction, slow motion, sound effects, music and the posting text. A video is a small JSON file; the Studio or one command renders it.
    </p>
    <p align="center">
    <img src="docs/images/format-territory.jpg" width="150" alt="Territory battle between Brazil and Argentina" />
    <img src="docs/images/format-evolve.jpg" width="150" alt="Characters evolving in a flask" />
    <img src="docs/images/format-maze.jpg" width="150" alt="Racers in a flooding maze" />
    <img src="docs/images/format-voxel.jpg" width="150" alt="Cubes that became an owl" />
    <br>
    <sub>Frames from four videos in <code>specs/videos</code>.</sub>
    </p>
</div>

---

<details>
<summary>Table of Contents</summary>

- [Introduction](#introduction)
- [Features](#features)
- [Satisfying Studio](#satisfying-studio)
- [Games](#games)
- [Inside a video](#inside-a-video)
- [How it works](#how-it-works)
- [Workflow](#workflow)
- [Packages](#packages)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Repository layout](#repository-layout)
- [Design choices](#design-choices)
- [Documentation](#documentation)
- [Planned](#planned)

</details>

## Introduction

"Who wins?" simulations hold attention because the ending is unknown and the rule is clear in two seconds. Making them by hand means coding a toy, recording it, cutting the boring parts and adding sound in an editor. Here the simulation already knows when the last fighter was about to lose, so the engine places the hook, the slow motion, the zoom and every sound by itself.

A video is `format + skin + seed`: the game, how it looks and sounds, and which run of it to show. Everything else is derived.

## Features

- **Twelve games**: battles, races, merges, puzzles and slow builds, each with its own parameters.
- **Built for retention**: a teaser of the climax, a rewind, slow motion on the decisive moments and an ending on screen.
- **Finds the exciting run**: seed mining plays dozens of runs in seconds and ranks them by drama.
- **Choose who wins, if you want**: ask for a winner and the search lists only runs that contender wins.
- **Looks as data**: characters, flags, emoji, your own images, colors, fonts and text live in a skin that many videos can share.
- **Sound that follows the action**: effects, music and mastering are synthesized from the events. Use your own recordings and songs, give each evolution its own sound and set its pitch.
- **Ready to post**: an MP4 at about -14 LUFS, a delivery check, and a `.txt` with title, description and hashtags.
- **Reproducible**: the same file always gives the same video.

## Satisfying Studio

A local web app (`npm run app`) for making and tweaking videos without touching JSON. The preview draws the same frames as the final render, so every edit shows up right away, and renders run in a queue on your machine.

| Library | New video |
| --- | --- |
| <img src="docs/images/studio-library.jpg" alt="Studio library with every video" width="100%"> | <img src="docs/images/studio-new-video.jpg" alt="Choosing a game for a new video" width="100%"> |
| Your videos and the templates, filtered by game | Pick a game by its picture; the Studio tries a few runs and opens the best one |
| **Editor** | **Sound** |
| <img src="docs/images/studio-editor.jpg" alt="Studio editor with preview, timeline and inspector" width="100%"> | <img src="docs/images/studio-sound.jpg" alt="Sound and pitch of each evolution" width="100%"> |
| Live preview, timeline, search for a better run and who should win | A sound and a pitch for each evolution, each with a play button |

The inspector shows only what changes the chosen game. The videos in `specs/videos/` and the looks in `skins/` are templates that the Studio never changes: what you create or edit is saved in `library/`, which Git ignores, so back that folder up yourself. A file there replaces the template with the same name, in the CLI too, and an edited template can be restored. Any length can be saved and rendered; outside 30 to 60 seconds you get a warning. Only a run without an ending stays as a draft in `out/.studio/drafts/`.

## Games

| `territory` | `swarm` | `strings` | `mathrace` |
| :---: | :---: | :---: | :---: |
| <img src="docs/images/format-territory.jpg" width="170" alt="Territory battle"> | <img src="docs/images/format-swarm.jpg" width="170" alt="Swarm conversion battle"> | <img src="docs/images/format-strings.jpg" width="170" alt="String battle royale"> | <img src="docs/images/format-mathrace.jpg" width="170" alt="Math race"> |
| Two balls paint a board with power-ups | Three crowds convert each other until one is left | Balls cut each other's strings | Formulas race through breaking floors |
| **`merge`** | **`evolve`** | **`springs`** | **`flag`** |
| <img src="docs/images/format-merge.jpg" width="170" alt="Merge ladder"> | <img src="docs/images/format-evolve.jpg" width="170" alt="Character evolution"> | <img src="docs/images/format-springs.jpg" width="170" alt="Spring ring"> | <img src="docs/images/format-flag.jpg" width="170" alt="Guess the flag"> |
| Equal balls merge up a ladder | A character evolves in a flask | An egg adds two springs per round trip | Colors pour into a flag to guess |
| **`dice`** | **`maze`** | **`grove`** | **`voxel`** |
| <img src="docs/images/format-dice.jpg" width="170" alt="Counting-down die"> | <img src="docs/images/format-maze.jpg" width="170" alt="Flooded maze"> | <img src="docs/images/format-grove.jpg" width="170" alt="Musical grove"> | <img src="docs/images/format-voxel.jpg" width="170" alt="Voxel roll-up"> |
| One die in the grid counts down | Racers flee a flood toward a knife | A pendulum plays a tune, or your song, and grows an island | A rolling clump of cubes becomes an animal |

A winner can be chosen in `territory`, `swarm`, `strings`, `maze` and `mathrace`. In `mathrace` the formulas decide most of it, so some of them may never win.

## Inside a video

Frames from `elements-last-fire`:

| 1. Hook | 2. Action | 3. Last stand | 4. Ending |
| :---: | :---: | :---: | :---: |
| <img src="docs/images/video-hook.jpg" width="170" alt="Hook: one against 179"> | <img src="docs/images/format-swarm.jpg" width="170" alt="The battle in progress"> | <img src="docs/images/video-last-stand.jpg" width="170" alt="Only one fire left"> | <img src="docs/images/video-winner.jpg" width="170" alt="Fire wins"> |

The teaser can be turned off, and a clock can count down on screen. More in [direction](docs/direction.md).

## How it works

1. **Simulate**: the game runs to its end from a seed and reports what happened and when.
2. **Direct**: the format turns those moments into beats: hook, slow motion, zoom, captions.
3. **Draw and mix**: picture and soundtrack read the same timeline, so they cannot drift.
4. **Render and check**: Remotion encodes the MP4, then QA measures size, length, loudness and peak.

## Workflow

```mermaid
flowchart TD
    A[Idea<br/>'Brazil vs Argentina'] --> B[Game + look<br/>format and skin]
    B --> C[Find a run<br/>ranked by drama, optional winner]
    C --> D{Edit}
    D -- Studio --> E[Live preview<br/>text, colors, sound, parameters]
    D -- CLI / agent --> F[spec JSON + contact sheet]
    E --> G[Render<br/>MP4 + posting text]
    F --> G
    G --> H[QA<br/>size, length, loudness]
    H -- notes --> D
    H -- ok --> I[Post<br/>TikTok, Reels, Shorts]
```

## Packages

| Package | What it does |
| --- | --- |
| [`packages/core`](packages/core) | Seeded random numbers, deterministic math, easing and the event vocabulary. |
| [`packages/sim`](packages/sim) | Circle physics and time-sampled recordings. |
| [`packages/skins`](packages/skins) | The skin schema and its validation. |
| [`packages/render`](packages/render) | Canvas primitives: sprites, text, effects and backdrops. |
| [`packages/director`](packages/director) | Turns beats into the timeline, the camera and audio cues. |
| [`packages/formats`](packages/formats) | The games, the format contract and the registry. |
| [`packages/audio`](packages/audio) | Sound synthesis, music beds, mix and mastering. |
| [`apps/cli`](apps/cli) | Seed mining, contact sheets, rendering and QA. |
| [`apps/studio`](apps/studio) | The Remotion composition that plays any spec. |
| [`apps/studio-server`](apps/studio-server) | Local API on 127.0.0.1:5274: files, uploads and the render queue. |
| [`apps/studio-web`](apps/studio-web) | The Studio: library, editor, inspector and render queue. |

## Requirements

| Requirement | Needed for |
| --- | --- |
| Node.js 22+ and npm 10 | Everything: one `npm install` at the root installs the workspace. |
| `ffmpeg` on the path | Contact sheets, sound and the delivery check. |
| Chrome Headless Shell | Rendering; Remotion downloads it on the first render. |

## Quick start

```sh
npm install
npm run app        # the Studio, on http://localhost:5273
```

Or work from the terminal:

```sh
npm run cli -- render brazil-argentina-territory                  # MP4 + .txt in out/videos/<date>_<time>/
npm run cli -- mine brazil-argentina-territory                    # rank seeds by drama
npm run cli -- mine brazil-argentina-territory --winner Brazil    # only runs that Brazil wins
npm run cli -- sheet brazil-argentina-territory                   # contact sheet in out/sheets/
npm run cli -- render --all                                       # every video
npm run studio                                                    # the composition in Remotion Studio
```

To make a video by hand, copy a file from `specs/videos/` to `library/videos/`, change its `id` and file name, then the `skin` or `seed`, look at its sheet and render it. `npm run cli` lists every command.

Checks:

```sh
npm test
npm run typecheck
```

## Repository layout

```text
AGENTS.md, CLAUDE.md     agent rules (CLAUDE.md points to AGENTS.md)
apps/                    cli, studio (Remotion), studio-server (local API), studio-web (the Studio)
packages/                core, sim, skins, render, director, formats, audio
library/                 your videos and looks (Git-ignored)
specs/videos/            template videos, one JSON file each
specs/formats/           what each game must reproduce from its reference
skins/                   template looks: characters, colors, text and sound
assets/                  images, flags, emoji, fonts and your sound effects
docs/                    guides and README images
out/                     renders, sheets and drafts (Git-ignored)
```

## Design choices

- **Simulate first, draw later.** Frames render out of order, so drawing is a pure function of time.
- **Engagement first, within the rules of the game.** The run can be picked for its hook or its winner; what viewers see still makes sense.
- **Direction is data.** Games describe beats; only the director moves time or the camera.
- **Sound follows events.** No effect is placed by hand.
- **One format for everyone.** The Studio, the CLI and agents read and write the same kind of files.

## Documentation

| Topic | Document |
| --- | --- |
| Agent rules and conventions | [AGENTS.md](AGENTS.md) |
| Pipeline, packages and adding a game | [docs/architecture.md](docs/architecture.md) |
| Hook, zoom, freeze and slow motion | [docs/direction.md](docs/direction.md) |
| Looks, characters and uploads | [docs/skins.md](docs/skins.md) |
| Sounds, music, voices and pitch | [docs/audio.md](docs/audio.md) |
| Video files | [specs/README.md](specs/README.md) |
| Reference videos | [docs/references.md](docs/references.md) |

## Planned

Voice and captions in Portuguese, a weekly batch planner and more voxel animals: see the [roadmap](docs/roadmap.md).
