# Musical grove

- Reference: `Dg5KBgjtBDG`
- Code: `packages/formats/src/grove`

## Must reproduce

- A double pendulum pops pods in the sky.
- Each hit plays the next note of Ode to Joy and grows a tree on the island.
- `N% green` counter; at 100% a rainbow and golden light.

## With a song

The swing never bends to the music. It is known in advance, so each pod is
placed where the arm arrives exactly on a note of `audio.song`, and shows up
only after the last time the arm would have touched it. The last note plants
the last tree. `trees` is then the number of notes, and `pods` is not used.

## Good seed

No silence longer than about two seconds. With a song, `rushed` counts pods that
show for less than 0.3 s: prefer zero.
