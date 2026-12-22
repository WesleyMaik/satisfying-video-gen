# Your own files

Everything here except this page is ignored by git. The Studio puts uploads
here; you can also drop files by hand.

| Folder | Content | How a skin or spec names it |
| --- | --- | --- |
| `characters/<skin>/` | SVG or PNG pictures | `"src": "uploads/characters/<skin>/hero.png"` |
| `sfx/` | short effects: wav, mp3, ogg, flac, m4a | `"goal"` for `goal.mp3`; a built-in name replaces that sound |
| `music/` | background songs, same types, up to 10 minutes | `npm run cli -- song <name>` prints the entry |

Skins and specs that use these files are still in git, so **back this folder up
yourself**: on another computer those videos need a copy of it to render.

Only add files you may publish: platforms can mute or block a video for its
music.
