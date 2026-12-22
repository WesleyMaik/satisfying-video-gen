import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactElement } from "react";
import { api, messageOf, type LibraryData, type VideoEntry } from "../lib/api";
import { asObject } from "../lib/json";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { Notice } from "./controls";

/** Trash button that asks before deleting a video; `trigger` styles the button. */
export function DeleteVideoDialog({ entry, title, library, trigger, onDeleted }: {
  entry: VideoEntry;
  title: string;
  library: LibraryData;
  trigger: ReactElement;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { format } = asObject(entry.spec);
  const last = entry.revision !== null && !library.videos.some((other) => other.id !== entry.id && other.revision !== null && asObject(other.spec).format === format);

  const confirm = async (): Promise<void> => {
    setDeleting(true);
    setError(null);
    try {
      await api.remove(entry.id);
      setOpen(false);
      onDeleted();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setError(null);
      }}
    >
      <DialogTrigger render={trigger} aria-label={`Delete ${title}`}>
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Delete “{title}”?</DialogTitle>
          <DialogDescription>
            This deletes {entry.revision === null ? "the draft" : <code className="font-mono">specs/videos/{entry.id}.json</code>}
            {entry.revision !== null && entry.draftReason !== null && " and its draft"}. Its characters, colors, uploads and finished renders stay.
          </DialogDescription>
        </DialogHeader>
        {last && <Notice tone="warning">It is the only published video of the “{String(format)}” game, and the tests need one of each.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={deleting} />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={() => void confirm()} disabled={deleting}>
            {deleting ? <Spinner /> : <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />}
            Delete video
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
