# Formula race

- Reference: `DgvnCqYNJ9O, DhEY7RytTKM, DghYwQJMUKq`
- Code: `packages/formats/src/mathrace`

## Must reproduce

- Side-by-side lanes; balls break floors with growing hit points.
- Each floor applies the lane's formula to its ball count or power.
- Finish in a checkered line; slow motion and a big `X WINS`.
- The one-versus-two-thousand race is the same rules with two lanes.

## Good seed

Margin under a second, and the winner did not lead early.

## Options

- `jump` (20 to 330 px, default 230): peak of an average bounce. Raise it
  together with a lower `hitsPerSec`, or the balls look too fast.
