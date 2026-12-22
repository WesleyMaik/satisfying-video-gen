import { TextFontIcon } from "@hugeicons/core-free-icons";
import { FORMATS } from "@sve/formats";
import { copySchema } from "@sve/skins";
import { useEditor } from "../../lib/editor-context";
import { asObject } from "../../lib/json";
import { Section, TextControl } from "../controls";

const LABELS: Partial<Record<string, string>> = { title: "Title", subtitle: "Subtitle", winner: "Winner message", winnerSub: "Line under the winner", handle: "Your @" };

export function TextSection() {
  const { document, setSpec } = useEditor();
  const skinCopy = asObject(document.skin.copy);
  const copy = asObject(document.spec.copy);
  const used = FORMATS.find(({ id }) => id === document.spec.format)?.uses.copy ?? [];
  return (
    <Section title="Text" icon={TextFontIcon} defaultOpen>
      <p className="text-[0.7rem] leading-snug text-muted-foreground">
        Text between <code className="font-mono text-foreground">*asterisks*</code> takes the highlight color.
        {used.includes("winner") && (
          <>
            {" "}
            <code className="font-mono text-foreground">{"{winner}"}</code> becomes the winner's name.
          </>
        )}{" "}
        Changes here apply to this video only.
      </p>
      {used.map((key) => {
        const schema = copySchema.shape[key];
        const inherited = schema.safeParse(skinCopy[key]);
        const written = copy[key];
        return (
          <TextControl
            key={key}
            label={LABELS[key] ?? key}
            value={typeof written === "string" ? written : inherited.success ? inherited.data : ""}
            onReset={written === undefined ? undefined : () => setSpec(["copy", key], undefined)}
            onChange={(value) => setSpec(["copy", key], inherited.success && value === inherited.data ? undefined : value)}
          />
        );
      })}
    </Section>
  );
}
