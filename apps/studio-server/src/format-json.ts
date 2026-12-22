const LINE_LIMIT = 120;

/**
 * JSON in the style of the hand-written specs and skins: small objects and
 * arrays stay on one line, so a faction or a color pair is one line of diff.
 */
export function formatJson(value: unknown): string {
  return `${write(value, 0, true)}\n`;
}

function write(value: unknown, depth: number, root = false): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const pad = "  ".repeat(depth + 1);
  const entries = Array.isArray(value)
    ? value.map((entry) => ({ key: "", entry: entry as unknown }))
    : Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => ({ key: `${JSON.stringify(key)}: `, entry: entry as unknown }));
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (entries.length === 0) return `${open}${close}`;
  const inline = `${open}${entries.map(({ key, entry }) => key + write(entry, 0)).join(", ")}${close}`;
  if (!root && !inline.includes("\n") && pad.length + inline.length <= LINE_LIMIT) return inline;
  return `${open}\n${entries.map(({ key, entry }) => pad + key + write(entry, depth + 1)).join(",\n")}\n${"  ".repeat(depth)}${close}`;
}
