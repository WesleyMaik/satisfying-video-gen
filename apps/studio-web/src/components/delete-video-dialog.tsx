import { Delete02Icon, UndoIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactElement } from "react";
import { api, messageOf, type VideoEntry } from "../lib/api";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { Notice } from "./controls";

/**
 * Button that asks before deleting a video, or before returning an edited
 * template to how it was. A template as shipped has neither, so it renders nothing.
 */
export function DeleteVideoDialog({ entry, title, trigger, onDeleted }: {
  entry: VideoEntry;
  title: string;
  trigger: ReactElement;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const restores = entry.source === "edited";
  const icon = restores ? UndoIcon : Delete02Icon;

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

  if (entry.source === "template") return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setError(null);
      }}
    >
      <DialogTrigger render={trigger} aria-label={`${restores ? "Restore" : "Delete"} ${title}`} title={restores ? "Return to the template" : "Delete"}>
        <HugeiconsIcon icon={icon} strokeWidth={2} />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">{restores ? `Return “${title}” to the template?` : `Delete “${title}”?`}</DialogTitle>
          <DialogDescription>
            {restores
              ? "This drops your changes to this video. Characters and colors return too, unless another video uses them. Uploads and finished renders stay."
              : "Its characters, colors, uploads and finished renders stay."}
          </DialogDescription>
        </DialogHeader>
        {error && <Notice tone="error">{error}</Notice>}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={deleting} />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={() => void confirm()} disabled={deleting}>
            {deleting ? <Spinner /> : <HugeiconsIcon icon={icon} strokeWidth={2} />}
            {restores ? "Restore template" : "Delete video"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
