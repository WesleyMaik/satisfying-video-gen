import { Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { SpriteSpec } from "@sve/skins";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { api, messageOf, type SoundFile, type UploadForm } from "../lib/api";
import { slugOf } from "../lib/document";
import { useEditor } from "../lib/editor-context";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { toast } from "../ui/toast";
import { ControlRow, Notice, SwitchControl, TextControl } from "./controls";

const NAME_HINT = "Lowercase letters, numbers and dashes.";

/** File and name: what both kinds of upload need. */
function UploadFields({ accept, suggestedName, submitLabel, extra, preview, onSubmit }: {
  accept: string;
  suggestedName: string;
  submitLabel: string;
  extra?: ReactNode;
  preview?: (file: File) => ReactNode;
  onSubmit: (form: UploadForm) => Promise<void>;
}) {
  const fileId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState(slugOf(suggestedName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ file, name });
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <ControlRow label="File">
        <Input
          id={fileId}
          type="file"
          accept={accept}
          aria-label="File"
          onChange={(event) => {
            const chosen = event.target.files?.[0] ?? null;
            setFile(chosen);
            setError(null);
            if (chosen && !name) setName(slugOf(chosen.name.replace(/\.[^.]*$/, "")));
          }}
        />
      </ControlRow>
      {file && preview?.(file)}
      <TextControl label="Name" mono value={name} onChange={setName} hint={NAME_HINT} />
      {extra}
      {error && <Notice tone="error">{error}</Notice>}
      <DialogFooter>
        <Button type="submit" disabled={busy || !file || !name}>
          {busy ? <Spinner /> : <HugeiconsIcon icon={Upload04Icon} strokeWidth={2} />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ImagePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!url) return null;
  return (
    <div className="flex items-center gap-3">
      <img
        src={url}
        alt="Preview"
        onLoad={({ currentTarget }) => setSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
        className="size-20 rounded-xl bg-[repeating-conic-gradient(#2a2434_0_25%,#1d1924_0_50%)] bg-[length:12px_12px] object-contain"
      />
      <p className="text-xs text-muted-foreground">
        {size && size.width !== size.height ? "This picture is not square, so it will look stretched or small." : "Square pictures with a transparent background look best."}
      </p>
    </div>
  );
}

export function UploadImageDialog({ open, onOpenChange, skinId, suggestedName, onUploaded }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  skinId: string;
  suggestedName: string;
  onUploaded: (sprite: SpriteSpec, needsReview: boolean) => void;
}) {
  const [recognizable, setRecognizable] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Upload a picture</DialogTitle>
          <DialogDescription>
            SVG or PNG, up to 5 MB. It is stored in <code className="font-mono">assets/uploads/characters/{skinId}/</code>.
          </DialogDescription>
        </DialogHeader>
        <UploadFields
          accept=".svg,.png"
          suggestedName={suggestedName}
          submitLabel="Upload image"
          preview={(file) => <ImagePreview file={file} />}
          extra={
            <SwitchControl
              label="Shows a real person, brand or known character"
              hint="Every render then reminds you to check the rights before posting."
              checked={recognizable}
              onChange={setRecognizable}
            />
          }
          onSubmit={async (form) => {
            const { sprite } = await api.uploadImage(skinId, form);
            onUploaded(sprite, recognizable);
            onOpenChange(false);
            toast.add({ title: "Image uploaded", description: `assets/${sprite.src}`, type: "success" });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function UploadAudioDialog({ trigger, title, description, send, onUploaded }: {
  trigger: string;
  title: string;
  description: string;
  send: (form: UploadForm) => Promise<SoundFile>;
  onUploaded: (file: SoundFile) => void;
}) {
  const { refresh } = useEditor();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" />}>
        <HugeiconsIcon icon={Upload04Icon} strokeWidth={2} />
        {trigger}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <UploadFields
          accept=".wav,.mp3,.ogg,.flac,.m4a"
          suggestedName=""
          submitLabel="Upload"
          onSubmit={async (form) => {
            const file = await send(form);
            refresh();
            setOpen(false);
            onUploaded(file);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function UploadSoundDialog() {
  return (
    <UploadAudioDialog
      trigger="Upload a sound"
      title="Upload a sound effect"
      description="wav, mp3, ogg, flac or m4a, up to 20 seconds and 10 MB. Every video can use it."
      send={api.uploadSound}
      onUploaded={({ id }) => toast.add({ title: `Sound “${id}” added`, description: "Pick it in any list of the Sound section.", type: "success" })}
    />
  );
}

export function UploadSongDialog({ onUploaded }: { onUploaded: (id: string) => void }) {
  return (
    <UploadAudioDialog
      trigger="Upload a song"
      title="Upload a background song"
      description="wav, mp3, ogg, flac or m4a, from 5 seconds to 10 minutes and up to 60 MB. Use songs you may publish: platforms can mute or block a video for its music."
      send={api.uploadSong}
      onUploaded={({ id }) => onUploaded(id)}
    />
  );
}
