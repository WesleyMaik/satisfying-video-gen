# Voxel roll-up

- Reference: `Dg5fmwRBf-L`
- Code: `packages/formats/src/voxel`

## Must reproduce

- A clump rolls over a checkered floor and picks up loose cubes.
- Every cube already lies where its slot will touch the ground.
- The clump stands up, faces the camera and gets its name.
- The question is on screen, the answer only at the end.

## Good seed

None; choose the animal with `params.creature`.

## Options

- `gridLocked` (default true): tumbles in quarter turns, every cube on the
  floor grid, and rolls home so it ends upright. False rolls along a curve in
  any direction, like the reference.
- `jelly` (0 to 1, default 0): gelatin look with squash, sway and highlights.
  See `specs/videos/voxel-frog-jelly.json`.
