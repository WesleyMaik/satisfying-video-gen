# Character evolution

- Reference: `DhN-agwnYUb`
- Code: `packages/formats/src/evolve`

## Must reproduce

- Characters fall one by one into a round flask with free 2D physics; two equal forms merge into the next.
- Question inside the glass for the first seconds; level at the top right.
- Score below the flask, replaced by the form's name each time a new one appears.
- Row of forms under the score, hidden ones as `?`. The glass takes the color of the current form.
- Each form shouts lower than the previous one.
- The last form fills the glass, strains it for 1.7 s, shatters it and gets its name in huge letters.

## Good seed

All forms are reached within 60 seconds of video, with no long wait between two of them and a pair of the last-but-one form on screen before the end.
