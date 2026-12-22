import type { LibraryData, VideoEntry } from "../lib/api";
import { exampleOf } from "../lib/skins";
import { useThumbnail } from "../lib/thumbnails";

export function Thumbnail({ entry, library }: { entry: VideoEntry; library: LibraryData }) {
  const url = useThumbnail(entry, library);
  return url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center font-heading text-2xl text-muted-foreground/40">?</span>;
}

/** What a format looks like, taken from one of its videos. */
export function FormatThumbnail({ formatId, library }: { formatId: string; library: LibraryData }) {
  const entry = exampleOf(formatId, library);
  return entry ? <Thumbnail entry={entry} library={library} /> : <span className="text-2xl text-muted-foreground/40">?</span>;
}
