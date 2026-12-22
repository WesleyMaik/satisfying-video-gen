import { Alert02Icon, CheckmarkCircle02Icon, Film01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { FORMATS } from "@sve/formats";
import { cn } from "cn";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useLoaderData, useNavigate, useParams, useRevalidator } from "react-router";
import { AppHeader } from "../components/app-header";
import { Notice, Section } from "../components/controls";
import { DeleteVideoDialog } from "../components/delete-video-dialog";
import { ParamsSection } from "../components/inspector/params-section";
import { PostSection } from "../components/inspector/post-section";
import { LookSection } from "../components/inspector/look-section";
import { SoundSection } from "../components/inspector/sound-section";
import { TextSection } from "../components/inspector/text-section";
import { VideoSection } from "../components/inspector/video-section";
import { Preview } from "../components/preview";
import { OutputList } from "../components/renders-popover";
import { Sheet } from "../components/sheet";
import { Thumbnail } from "../components/thumbnail";
import { api, messageOf, type LibraryData, type VideoEntry } from "../lib/api";
import { titleOf, type VideoDocument } from "../lib/document";
import { EditorContext, type EditorContextValue } from "../lib/editor-context";
import { asObject, setPath, type Path } from "../lib/json";
import { skinOf } from "../lib/thumbnails";
import { documentOf, useAutosave, type SaveState, type SaveStatus } from "../lib/use-autosave";
import { usePreview } from "../lib/use-preview";
import { isActive, useRenders } from "../lib/use-renders";
import { useSoundtrack } from "../lib/use-soundtrack";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { EntityList } from "../ui/entity-list";
import { SearchField } from "../ui/search-field";
import { SegmentedControl } from "../ui/segmented-control";
import { Spinner } from "../ui/spinner";
import { StudioColumnBody, StudioColumnFooter, StudioColumnHeader, StudioShell } from "../ui/studio-shell";
import { toast } from "../ui/toast";

export function EditorPage() {
  const library = useLoaderData<LibraryData>();
  const { id } = useParams();
  const { revalidate } = useRevalidator();
  const [version, setVersion] = useState(0);
  const reloading = useRef(false);
  // The new files render a moment after the reload settles; remounting earlier would reopen the old ones.
  useEffect(() => {
    if (!reloading.current) return;
    reloading.current = false;
    setVersion((current) => current + 1);
  }, [library]);
  const entry = library.videos.find((video) => video.id === id);
  if (!entry) throw new Error(`There is no video named “${id}”`);
  // Remount per video, and to read the files again, so edits never leak between versions.
  return (
    <Editor
      key={`${entry.id}:${version}`}
      entry={entry}
      library={library}
      onReload={() => {
        reloading.current = true;
        void revalidate();
      }}
    />
  );
}

type Mode = "video" | "sheet";

function Editor({ entry, library, onReload }: { entry: VideoEntry; library: LibraryData; onReload: () => void }) {
  const { id } = entry;
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const refresh = useCallback(() => void revalidate(), [revalidate]);
  const [document, setDocument] = useState<VideoDocument>(() => documentOf(entry, library));
  const preview = usePreview(document);
  const { video } = preview;
  const save = useAutosave({ entry, document, preview, library, onSaved: refresh });
  const soundFiles = useMemo(() => [...library.sounds, ...library.songs].map(({ file }) => file).join(), [library.sounds, library.songs]);
  const soundtrack = useSoundtrack(video, soundFiles);
  const [mode, setMode] = useState<Mode>("video");
  const [startSec, setStartSec] = useState(0);
  const leaving = useRef(false);

  const tasks = useRenders().filter((task) => task.videoId === id);
  const rendering = tasks.some(isActive);
  const finished = tasks.filter((task) => task.status === "done").length;
  useEffect(() => {
    if (finished > 0) refresh();
  }, [finished, refresh]);

  const setSpec = useCallback((path: Path, value: unknown) => setDocument((current) => ({ ...current, spec: setPath(current.spec, path, value) })), []);
  const setSkin = useCallback((path: Path, value: unknown) => setDocument((current) => ({ ...current, skin: setPath(current.skin, path, value) })), []);
  const context: EditorContextValue = { id, document, library, video, save, setSpec, setSkin, replace: setDocument, refresh };

  const title = titleOf(document.spec, document.skin, id);
  const format = FORMATS.find((item) => item.id === document.spec.format);
  const render = async (draft: boolean): Promise<void> => {
    try {
      await api.render(id, draft);
      toast.add({ title: draft ? "Quick render queued" : "Render queued", description: "Follow it in Renders." });
      if (document.skin.requiresRightsReview === true) {
        toast.add({ title: "Rights review needed", description: "This video shows a real person, brand or known character. Check the rights before posting.", type: "warning" });
      }
    } catch (error) {
      toast.add({ title: "Render failed to start", description: messageOf(error), type: "error" });
    }
  };
  const renderBlock = rendering ? "Already in the render queue" : save.status === "saved" ? null : save.status === "draft" ? (save.reason ?? "This video is a draft") : save.status === "saving" ? "Saving the last change" : "Save the video first";

  const discardDraft = async (): Promise<void> => {
    try {
      await api.discardDraft(id);
      onReload();
    } catch (error) {
      toast.add({ title: "Discard failed", description: messageOf(error), type: "error" });
    }
  };

  return (
    <EditorContext value={context}>
      <LeaveGuard status={save.status} leaving={leaving} />
      <StudioShell
        header={
          <AppHeader
            actions={
              <>
                <SaveBadge save={save} />
                <DeleteVideoDialog
                  entry={entry}
                  title={title}
                  library={library}
                  onDeleted={() => {
                    leaving.current = true;
                    navigate("/");
                  }}
                  trigger={<Button size="icon" variant="outline" disabled={rendering} title="Delete video" className="hover:text-destructive" />}
                />
                <Button variant="secondary" title={renderBlock ?? "Faster, at 30 fps"} disabled={renderBlock !== null} onClick={() => void render(true)}>
                  Quick render
                </Button>
                <Button title={renderBlock ?? "Final quality, at 60 fps"} disabled={renderBlock !== null} onClick={() => void render(false)}>
                  <HugeiconsIcon icon={Film01Icon} strokeWidth={2} />
                  Render
                </Button>
              </>
            }
          >
            <span className="max-w-64 truncate rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground shadow-glow">{title}</span>
          </AppHeader>
        }
        sidebar={<VideoList library={library} selectedId={id} />}
        inspector={
          <>
            <StudioColumnHeader className="gap-1">
              <span className="truncate font-heading text-base font-semibold">{id}</span>
              <span className="text-xs text-muted-foreground">{video ? `${video.report.videoSec.toFixed(1)}s · ${format?.name ?? "Unknown format"}` : "Opening…"}</span>
            </StudioColumnHeader>
            <StudioColumnBody className="flex flex-col gap-4">
              <SaveNotices save={save} canDiscard={entry.revision !== null} onReload={onReload} onDiscard={() => void discardDraft()} />
              <VideoSection />
              <TextSection />
              <ParamsSection />
              <LookSection />
              <SoundSection />
              <PostSection />
              {entry.outputs.length > 0 && (
                <Section title="Finished renders" icon={Film01Icon} defaultOpen>
                  <OutputList files={entry.outputs} />
                </Section>
              )}
            </StudioColumnBody>
          </>
        }
      >
        <div className="stage-dots flex h-full min-h-0 flex-col gap-3 rounded-3xl border border-border bg-surface-1/40 p-4">
          <div className="flex min-h-10 items-center justify-between gap-3">
            <SegmentedControl
              label="Preview"
              value={mode}
              options={[
                { value: "video", label: "Video" },
                { value: "sheet", label: "Frames" },
              ]}
              onValueChange={setMode}
            />
            <StageStatus busy={preview.busy} stale={preview.error !== null && video !== null} soundError={soundtrack.error} soundReady={soundtrack.src !== undefined || !video} />
          </div>
          <div className="min-h-0 flex-1">
            {!video ? (
              <div className="grid h-full place-items-center">
                {preview.error ? <Notice tone="error" className="max-w-md font-mono whitespace-pre-wrap">{preview.error}</Notice> : <Spinner className="size-8" />}
              </div>
            ) : mode === "video" ? (
              <Preview video={video} audioSrc={soundtrack.src} startSec={startSec} />
            ) : (
              <Sheet
                video={video}
                onSeek={(sec) => {
                  setStartSec(sec);
                  setMode("video");
                }}
              />
            )}
          </div>
        </div>
      </StudioShell>
    </EditorContext>
  );
}

function VideoList({ library, selectedId }: { library: LibraryData; selectedId: string }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const items = library.videos
    .map((entry) => ({ entry, title: titleOf(entry.spec, skinOf(entry, library), entry.id) }))
    .filter(({ entry, title }) => `${title} ${entry.id} ${String(asObject(entry.spec).format)}`.toLowerCase().includes(query.trim().toLowerCase()))
    .map(({ entry, title }) => ({
      id: entry.id,
      title,
      subtitle: entry.id,
      avatar: () => <Thumbnail entry={entry} library={library} />,
      badges: entry.error ? <Badge variant="destructive">Invalid</Badge> : entry.draftReason !== null ? <Badge variant="secondary">Draft</Badge> : undefined,
    }));
  return (
    <>
      <StudioColumnHeader>
        <SearchField label="Find a video…" value={query} onValueChange={setQuery} shortcut />
      </StudioColumnHeader>
      <StudioColumnBody>
        <EntityList label="Videos" selectedId={selectedId} onSelect={(id) => navigate(`/videos/${id}`)} items={items} empty={<p className="p-3 text-xs text-muted-foreground">No video matches.</p>} />
      </StudioColumnBody>
      <StudioColumnFooter>
        Edits save to <code className="font-mono">specs/videos/{selectedId}.json</code>, the same file the CLI and the agent use.
      </StudioColumnFooter>
    </>
  );
}

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  draft: "Draft",
  invalid: "Invalid",
  choice: "Not saved",
  conflict: "Not saved",
  failed: "Not saved",
};

function SaveBadge({ save }: { save: SaveState }) {
  const { status, reason } = save;
  return (
    <span
      role="status"
      title={reason ?? undefined}
      className={cn(
        "mr-1 flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs whitespace-nowrap",
        status === "saved" && "text-muted-foreground",
        (status === "draft" || status === "choice") && "border-warning/40 text-warning",
        (status === "invalid" || status === "conflict" || status === "failed") && "border-destructive/40 text-destructive",
      )}
    >
      {status === "saved" && <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} className="size-3.5" />}
      {SAVE_LABEL[status]}
    </span>
  );
}

function SaveNotices({ save, canDiscard, onReload, onDiscard }: { save: SaveState; canDiscard: boolean; onReload: () => void; onDiscard: () => void }) {
  const { status, reason } = save;
  if (status === "invalid") return <Notice tone="error"><span className="font-mono whitespace-pre-wrap">{reason}</span></Notice>;
  if (status === "draft") {
    return (
      <Notice tone="warning">
        <span>Kept as a draft: {reason} {canDiscard && "The published file has not changed."}</span>
        {canDiscard && <Button size="xs" variant="outline" className="self-start" onClick={onDiscard}>Discard draft</Button>}
      </Notice>
    );
  }
  if (status === "conflict") {
    return (
      <Notice tone="error">
        <span>{reason}</span>
        <Button size="xs" variant="outline" className="self-start" onClick={onReload}>Reload and drop my last edits</Button>
      </Notice>
    );
  }
  if (status === "failed") {
    return (
      <Notice tone="error">
        <span>{reason}</span>
        <Button size="xs" variant="outline" className="self-start" onClick={save.retry}>Try again</Button>
      </Notice>
    );
  }
  if (status === "choice") return <Notice tone="warning">Other videos use these characters or colors. Choose below who gets the change.</Notice>;
  return null;
}

function StageStatus({ busy, stale, soundError, soundReady }: { busy: boolean; stale: boolean; soundError: string | null; soundReady: boolean }) {
  if (busy) return <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Spinner /> Simulating…</span>;
  if (stale) return <span className="flex items-center gap-1.5 rounded-full bg-warning/15 px-3 py-1.5 text-xs font-medium text-warning"><HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3.5" /> Showing the last valid version</span>;
  if (soundError) return <span title={soundError} className="max-w-sm truncate text-xs text-destructive">No sound: {soundError}</span>;
  if (!soundReady) return <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Spinner /> Mixing sound…</span>;
  return null;
}

/** Waits for a save in progress before leaving, and asks before dropping edits that cannot be saved. */
function LeaveGuard({ status, leaving }: { status: SaveStatus; leaving: React.RefObject<boolean> }) {
  const unsaved = status !== "saved" && status !== "draft";
  const blocker = useBlocker(useCallback(() => unsaved && !leaving.current, [unsaved, leaving]));
  useEffect(() => {
    if (blocker.state === "blocked" && !unsaved) blocker.proceed();
  }, [blocker, unsaved]);
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  return (
    <Dialog open={blocker.state === "blocked" && status !== "saving"} onOpenChange={(open) => !open && blocker.reset?.()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Leave without saving?</DialogTitle>
          <DialogDescription>The last edits are not saved and would be lost.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => blocker.reset?.()}>Stay</Button>
          <Button variant="destructive" onClick={() => blocker.proceed?.()}>Leave</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
