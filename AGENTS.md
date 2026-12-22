# AGENTS.md

Seeded engine that turns simulations into finished 30 to 60 second vertical
videos: picture, camera direction, sound and posting text.

A video is a JSON spec: `format + skin + seed`. Everything else is derived.

## Where to work

| Goal | Edit | Read first |
| --- | --- | --- |
| New video from existing parts | `library/videos/<id>.json` (`specs/videos/` for a template) | `specs/README.md` |
| New look, characters or sounds | `library/skins/<id>.json`, `assets/uploads/` (`skins/`, `assets/` for a template) | `docs/skins.md` |
| Hook, zoom, freeze, slow motion | a format's `direct()` | `docs/direction.md` |
| Music bed, effect or meme sound | `packages/audio` | `docs/audio.md` |
| Local editor (`npm run app`) | `apps/studio-web`, `apps/studio-server` | `README.md` |
| New game | `packages/formats/src/<id>/` | `docs/architecture.md` |
| Fidelity to a reference | `specs/formats/<id>.md` | `docs/references.md` |

## Loop

```sh
npm run cli -- mine <spec> --count 60     # rank seeds, seconds each
npm run cli -- sheet <spec> --frames 18   # look at frames without rendering
npm run cli -- render <spec>              # out/videos/<date>_<time>/<id>.mp4 + .txt, then QA
npm test && npm run typecheck
```

`npm run app` opens the Studio, a local editor of the same spec and skin files.
Its parameter forms come from each format's Zod schema, so a new parameter needs
no Studio change: name it with `.meta({ title, description })` and use `choice()`
for a closed list, which becomes a picker with names and pictures.

`npm run cli` lists every command. Look at the sheet before any render, and
next to the reference sheet in `references/` when fidelity is the question.

## Rules

1. **Simulate first, draw later.** `simulate()` is pure and seeded. Drawing is
   a pure function of time, because frames render out of order.
2. **Deterministic math in simulations.** Use `deterministicSinCos` and
   `vectorLength` from `@sve/core`; `Math.sin`, `Math.cos`, `Math.hypot`,
   `**` with fractions, `Math.random` and `Date` may differ between Node and Chromium. They are
   fine in drawing code, except `Math.random` and `Date`.
3. **Engagement first, within the rules of the game.** This is entertainment:
   the outcome may be steered (`mine --winner`, parameters) for a better hook,
   as long as the simulation still makes sense to a viewer.
4. **The reference wins.** Match its mechanic, layout and pacing before adding
   style. Do not invent minigames that viewers cannot read in two seconds.
5. **Direction is data.** Formats return beats; only `packages/director` moves
   time or the camera.
6. **Rights.** The owner chooses the songs in `assets/uploads`; never add one
   yourself. Real people, brands or recognizable
   characters need `requiresRightsReview: true`.
7. **Sound follows events.** Never place a sound by hand on the video clock.
8. **Generated files and uploads stay out of git**: `out/`, `references/`,
   `assets/uploads/`, and `library/`, the videos and looks of the owner. A file
   there replaces the template of the same name. Change `specs/videos/` and
   `skins/` only when asked for a template; they must not use uploads.

## Code

- Node 22, strict TypeScript, no `any`. Packages export TypeScript source;
  there is no build step.
- Dependencies point one way: `core → sim → skins → render → director →
  formats → audio → apps`. A format never imports another format.
- Code, docs and on-screen text in English. TSDoc on public APIs; comments
  explain why, not what.
- A new package needs a second real consumer.

## Done means

- `npm test` and `npm run typecheck` pass. The tests replay every spec, so a
  rule change that breaks a published seed shows up there: mine a new one.
- A sheet was viewed, and `render` reported PASS if a video was delivered.
