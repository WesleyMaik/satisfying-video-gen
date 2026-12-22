import { SlidersHorizontalIcon } from "@hugeicons/core-free-icons";
import { FORMATS } from "@sve/formats";
import { useMemo } from "react";
import { useEditor } from "../../lib/editor-context";
import { asObject } from "../../lib/json";
import { fieldsOf } from "../../lib/schema-form";
import { Button } from "../../ui/button";
import { Section } from "../controls";
import { SchemaForm } from "../schema-form";

export function ParamsSection() {
  const { document, setSpec } = useEditor();
  const format = FORMATS.find(({ id }) => id === document.spec.format);
  const fields = useMemo(() => (format ? fieldsOf(format.paramsSchema) : []), [format]);
  const params = asObject(document.spec.params);
  const changed = Object.keys(params).length;
  const write = (next: Record<string, unknown>): void => setSpec(["params"], Object.keys(next).length > 0 ? next : undefined);
  return (
    <Section title="Game parameters" icon={SlidersHorizontalIcon}>
      <SchemaForm key={format?.id} fields={fields} value={params} onChange={write} />
      {changed > 0 && (
        <Button size="sm" variant="outline" className="self-start" onClick={() => write({})}>
          Reset all ({changed})
        </Button>
      )}
    </Section>
  );
}
