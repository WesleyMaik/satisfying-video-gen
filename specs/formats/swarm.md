# Swarm conversion

- Reference: `DgQx5BhyGSp, Dg8RxzSBj6S, Df1UvSrMw-K, DhDO_T5yjlL`
- Code: `packages/formats/src/swarm`

## Must reproduce

- Three crowds of 60. Touching the prey converts it; the last kind left wins.
- Bold title on top, bordered arena, stacked share bar and live counts below.
- Crowds move as schools, chase prey and flee predators; characters have eyes.
- Camera pushes in when a faction is down to one survivor, with `ONLY 1 X LEFT!`.

## Good seed

The winner had one survivor at some point, and leads change often.

## Options

- `speed` (default 310 px/s): higher speeds end sooner. Raise `immunitySec` or
  lower `aggression` to keep the battle above 30 s, then mine a new seed.
