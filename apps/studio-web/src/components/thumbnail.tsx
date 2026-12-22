import type { LibraryData, VideoEntry } from "../lib/api";
import { useThumbnail } from "../lib/thumbnails";

export function Thumbnail({ entry, library }: { entry: VideoEntry; library: LibraryData }) {
  const url = useThumbnail(entry, library);
  return url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center font-heading text-2xl text-muted-foreground/40">?</span>;
}
