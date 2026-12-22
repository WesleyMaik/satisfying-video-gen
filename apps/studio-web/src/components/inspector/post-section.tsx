import { Copy01Icon, Share01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { messageOf } from "../../lib/api";
import { useEditor } from "../../lib/editor-context";
import { Button } from "../../ui/button";
import { toast } from "../../ui/toast";
import { ControlRow, Section } from "../controls";

export function PostSection() {
  const { video } = useEditor();
  if (!video) return null;
  const { title, description, hashtags } = video.session.metadata;
  const parts = [
    ["Title", title],
    ["Description", description],
    ["Hashtags", hashtags.join(" ")],
  ] as const;
  const copy = (label: string, text: string): void => {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.add({ title: `${label} copied`, type: "success" }))
      .catch((error: unknown) => toast.add({ title: "Copy failed", description: messageOf(error), type: "error" }));
  };
  return (
    <Section title="Post" icon={Share01Icon}>
      {parts.map(([label, text]) => (
        <ControlRow key={label} label={label}>
          <div className="flex items-start gap-2 rounded-xl bg-surface-1/60 p-2.5">
            <p className="min-w-0 flex-1 text-xs break-words select-text">{text}</p>
            <Button size="icon-xs" variant="ghost" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => copy(label, text)}>
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
            </Button>
          </div>
        </ControlRow>
      ))}
      <Button size="sm" variant="secondary" className="self-start" onClick={() => copy("Post", parts.map(([, text]) => text).join("\n\n"))}>
        <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
        Copy all
      </Button>
    </Section>
  );
}
