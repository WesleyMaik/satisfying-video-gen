# Audio

Everything but your own files is synthesized at 48 kHz from the event log, so
it carries no third-party rights. Sources: `packages/audio/src`.

- **Events.** Each format event has a default sound; `audio.sounds` in a skin
  replaces it. Dense events are thinned and tuned to the key of the bed.
- **Beds** (`audio.music`): `arcade`, `phonk`, `marimba`, `suspense`, `none`.
  The bar grid restarts at each payoff, so the drop lands on the hit.
- **Songs** (`audio.song`): a recording of yours in place of the bed. See below.
- **Melodies** (`audio.melody`): public-domain tunes advanced one note per
  collision: `ode-to-joy`, `fur-elise`, `mountain-king`, `turkish-march`,
  `canon`.
- **Memes** (`audio.memes`): stingers on `hook`, `spotlight`, `eliminate` and
  `victory`.
- **Voices** (`audio.voices`): one sound id per ladder step, first to last, for
  `evolve` and `merge`. Without it, `evolve` shouts lower at each form. To use
  recordings, add `assets/uploads/sfx/form-1.wav` and so on and list their names.
- **Pitches** (`audio.pitches`): semitones per ladder step, -24 to 24, on top of
  whatever sound plays there. A lower pitch also lasts longer.
- **Tension.** Beats with `tension` duck and filter the music and add a
  heartbeat, a riser and an impact.

## Your own song

Upload it in the Studio (Sound, "Upload a song"), or put the file in
`assets/uploads/music` and paste what `npm run cli -- song <name>` prints into the
`audio` of a spec. `--from 42` starts at another second.

`analyzeSong` finds tempo, beats, onsets and key. `cutSong` picks the liveliest
stretch, repeats a short song on a whole bar, and chooses about 1.7 strong
onsets per second. They are written to the spec as `notes`, so Node and the
browser replay the same video. Effects are tuned to `root`, the opening glimpse
plays the bars before the ending, and the melody setting is ignored.

`grove` hits those notes: see `specs/formats/grove.md`. In the other games the
song is background. A format that wants to follow it reads
`skin.audio.song.notes` in `simulate()` and must not bend time in `direct()`.

## Sound ids

Tonal: `marimba kalimba bell glass chime pluck blip pop bubble coin
cowbell-lead string`. Impact: `thud clack tick snap slash splat shatter crunch
zap powerup whoosh impact boom heartbeat riser rewind`. Meme: `meme-boom
airhorn sad-trombone record-scratch bonk boing buzzer tada dun-dun-dun cheer
fart quack ding`. Voice: `shout`.

Your own files go in `assets/uploads/sfx`; see its README.

## Delivery

The master targets -14 LUFS with a true peak limiter. `qa` measures the
encoded MP4 and fails outside -16 to -12 LUFS or above -1 dBTP.

Numbers do not replace ears: listen to a new bed or sound before publishing.
