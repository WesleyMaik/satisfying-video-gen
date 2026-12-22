# Counting die

- Reference: `DgdD_CXBCUj`
- Code: `packages/formats/src/dice`

## Must reproduce

- 8 by 10 grid with coordinates; all dice roll together.
- Exactly one die counts 6 to 1 in a loop.
- The answer is never shown; viewers comment the coordinate. The CLI prints it.

## Good seed

No other die shows a countdown by chance.

## Options

- `columns` (3 to 8) and `rows` (3 to 10), default 6 by 6. The reference uses
  8 by 10, which is much harder. Dice grow as the board shrinks.
- `rolls` and `rollSec` set the length; `reveal` shows the answer.
