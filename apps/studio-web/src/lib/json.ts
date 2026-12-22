/** Raw JSON as it sits in a spec or skin file. */
export type JsonObject = Record<string, unknown>;
export type Path = readonly (string | number)[];

export const isObject = (value: unknown): value is JsonObject => typeof value === "object" && value !== null && !Array.isArray(value);

export const asObject = (value: unknown): JsonObject => (isObject(value) ? value : {});

export const sameJson = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((entry, index) => sameJson(entry, b[index]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && sameJson(a[key], b[key]));
};

/**
 * Copy of `source` with `value` at `path`. `undefined` removes the key, and an
 * object left empty goes with it, so a file only holds what the user chose.
 */
export function setPath<T>(source: T, path: Path, value: unknown): T {
  const [head, ...rest] = path;
  if (head === undefined) return value as T;
  if (Array.isArray(source)) {
    const copy: unknown[] = [...source];
    const next = rest.length === 0 ? value : setPath(copy[Number(head)], rest, value);
    if (next === undefined) copy.splice(Number(head), 1);
    else copy[Number(head)] = next;
    return copy as T;
  }
  const { [head]: current, ...others } = asObject(source);
  const next = rest.length === 0 ? value : setPath(current, rest, value);
  const drop = next === undefined || (value === undefined && isObject(next) && Object.keys(next).length === 0);
  if (drop) return others as T;
  return { ...asObject(source), [head]: next } as T;
}
