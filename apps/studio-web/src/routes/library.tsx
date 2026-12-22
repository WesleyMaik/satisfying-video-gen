import { Copy01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { FORMATS } from "@sve/formats";
import { useMemo, useState } from "react";
import { Link, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { AppHeader } from "../components/app-header";
import { DeleteVideoDialog } from "../components/delete-video-dialog";
import { NewVideoDialog } from "../components/new-video-dialog";
import { Thumbnail } from "../components/thumbnail";
import { api, messageOf, type LibraryData, type VideoEntry } from "../lib/api";
import { freeName, titleOf } from "../lib/document";
import { asObject } from "../lib/json";
import { skinOf } from "../lib/thumbnails";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { FilterBar } from "../ui/filter-bar";
import { SearchField } from "../ui/search-field";
import { StudioShell } from "../ui/studio-shell";
import { toast } from "../ui/toast";

const formatName = (id: unknown): string => FORMATS.find((format) => format.id === id)?.name ?? String(id ?? "Unknown");

/** Every video as a 9:16 card: the ones of the owner first, then the templates. */
export function LibraryPage() {
  const library = useLoaderData<LibraryData>();
  const [query, setQuery] = useState("");
  const [formats, setFormats] = useState<string[]>([]);
  const cards = useMemo(() => library.videos.map((entry) => ({ entry, spec: asObject(entry.spec), title: titleOf(entry.spec, skinOf(entry, library), entry.id) })), [library]);
  const yours = library.videos.filter((entry) => entry.source !== "template").length;
  const needle = query.trim().toLowerCase();
  const visible = cards.filter(
    ({ entry, spec, title }) =>
      (formats.length === 0 || formats.includes(String(spec.format))) && `${title} ${entry.id} ${formatName(spec.format)} ${String(spec.skin)}`.toLowerCase().includes(needle),
  );
  const options = FORMATS.map(({ id, name }) => ({ value: id, label: name, count: cards.filter(({ spec }) => spec.format === id).length })).filter(({ count }) => count > 0);

  return (
    <StudioShell header={<AppHeader actions={<NewVideoDialog library={library} />} />}>
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-2 pt-2 pb-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-bold tracking-tight">
              Oddly <span className="text-primary">satisfying</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              {yours > 0 && `${yours} of yours and `}
              {cards.length - yours} templates. Edit a template and the Studio keeps a copy for you.
            </p>
          </div>
          <SearchField label="Find a video…" value={query} onValueChange={setQuery} shortcut className="w-72" />
        </div>
        <FilterBar label="Game" options={options} value={formats} onValueChange={setFormats} />
        {visible.length === 0 ? (
          <div className="grid place-items-center rounded-3xl border border-dashed border-border py-20 text-center">
            <p className="font-heading text-lg font-semibold">Nothing here yet</p>
            <p className="text-sm text-muted-foreground">{cards.length === 0 ? "Create a video or ask the agent to generate one." : "No video matches the search and filters."}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
            {visible.map(({ entry, spec, title }) => (
              <VideoCard key={entry.id} entry={entry} title={title} subtitle={formatName(spec.format)} library={library} />
            ))}
          </ul>
        )}
      </div>
    </StudioShell>
  );
}

const HOVER_BUTTON = "opacity-0 shadow-soft group-hover/card:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100";

function VideoCard({ entry, title, subtitle, library }: { entry: VideoEntry; title: string; subtitle: string; library: LibraryData }) {
  const { revalidate } = useRevalidator();
  const navigate = useNavigate();
  const duplicate = async (): Promise<void> => {
    try {
      const id = freeName(`${entry.id}-copy`, new Set(library.videos.map((video) => video.id)));
      await api.create({ ...asObject(entry.spec), id }, entry.skin ?? undefined);
      navigate(`/videos/${id}`);
    } catch (error) {
      toast.add({ title: "Duplicate failed", description: messageOf(error), type: "error" });
    }
  };
  return (
    <li className="group/card relative">
      <Link to={`/videos/${entry.id}`} className="group flex flex-col gap-2 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="relative block aspect-[9/16] overflow-hidden rounded-2xl border border-border bg-surface-2 shadow-soft transition-[transform,box-shadow,border-color] duration-200 group-hover:-translate-y-1 group-hover:-rotate-1 group-hover:border-primary/60 group-hover:shadow-glow">
          <Thumbnail entry={entry} library={library} />
          <span className="absolute inset-x-2 bottom-2 flex flex-wrap gap-1">
            <VideoBadges entry={entry} library={library} />
          </span>
        </span>
        <span className="flex flex-col px-0.5">
          <span className="truncate text-sm font-semibold group-hover:text-primary">{title}</span>
          <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
          <span className="truncate font-mono text-[0.7rem] text-muted-foreground">{entry.id}</span>
        </span>
      </Link>
      {/* Outside the link, so they never open the editor; shown on hover or focus. */}
      <span className="absolute top-2 right-2 flex gap-1">
        {!entry.error && (
          <Button size="icon-sm" variant="secondary" aria-label={`Duplicate ${title}`} title="Duplicate" onClick={() => void duplicate()} className={HOVER_BUTTON}>
            <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
          </Button>
        )}
        <DeleteVideoDialog
          entry={entry}
          title={title}
          onDeleted={() => {
            toast.add({ title: entry.source === "edited" ? `“${title}” is the template again` : `Deleted “${title}”` });
            void revalidate();
          }}
          trigger={<Button size="icon-sm" variant="secondary" className={`${HOVER_BUTTON} hover:text-destructive`} />}
        />
      </span>
    </li>
  );
}

function VideoBadges({ entry, library }: { entry: VideoEntry; library: LibraryData }) {
  return (
    <>
      {entry.error && (
        <Badge variant="destructive" title={entry.error}>
          Invalid
        </Badge>
      )}
      {entry.source !== "template" && <Badge>{entry.source === "edited" ? "Edited" : "Yours"}</Badge>}
      {entry.draftReason !== null && (
        <Badge variant="secondary" title={entry.draftReason}>
          Draft
        </Badge>
      )}
      {asObject(skinOf(entry, library)).requiresRightsReview === true && <Badge className="bg-toon-yellow text-black">Rights review</Badge>}
      {entry.outputs.length > 0 && <Badge className="bg-toon-green text-black">Rendered</Badge>}
    </>
  );
}
