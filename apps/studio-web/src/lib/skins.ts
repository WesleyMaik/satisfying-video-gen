import type { FormatHandle } from "@sve/formats";
import type { LibraryData, SkinEntry, VideoEntry } from "./api";
import { asObject, type JsonObject } from "./json";

export const factionsOf = (skin: unknown): JsonObject[] => {
  const { factions } = asObject(skin);
  return Array.isArray(factions) ? factions.map(asObject) : [];
};

/** `3 to 10 fighters`, for a format. */
export const castRange = ({ factions: { min, max }, uses: { cast } }: Pick<FormatHandle, "factions" | "uses">): string => {
  const { one, many } = cast ?? { one: "character", many: "characters" };
  return min === max ? `${min} ${min === 1 ? one : many}` : `${min} to ${max} ${many}`;
};

/** Whether a skin has as many factions as a format supports. */
const fits = (skin: unknown, { factions }: Pick<FormatHandle, "factions">): boolean => {
  const count = factionsOf(skin).length;
  return count >= factions.min && count <= factions.max;
};

/**
 * Skins worth offering for a format. Named characters work in any game with
 * room for them. Where a skin is only colors, one made for another game would
 * promise characters that never appear, so those stay out.
 */
export function looksFor(format: FormatHandle, { skins, videos }: Pick<LibraryData, "skins" | "videos">, currentId?: unknown): SkinEntry[] {
  const anyCast = format.uses.cast?.fields.includes("label") === true;
  return skins.filter((entry) => {
    if (entry.error !== null || !fits(entry.skin, format)) return false;
    if (anyCast || entry.id === currentId) return true;
    const users = videos.map(({ spec }) => asObject(spec)).filter((spec) => spec.skin === entry.id);
    return users.length === 0 || users.some((spec) => spec.format === format.id);
  });
}

/** A per-step list, such as `voices`, with one step changed; `empty` stands for a step left alone. */
export function withStep<T>(values: readonly T[], step: number, value: T, empty: T): T[] {
  const next = Array.from({ length: Math.max(values.length, step + 1) }, (_, index) => (index === step ? value : (values[index] ?? empty)));
  while (next.length > 0 && next.at(-1) === empty) next.pop();
  return next;
}

/** The video that best shows what a format looks like: a finished template first, so the pictures of the games stay put. */
export function exampleOf(formatId: string, { videos }: Pick<LibraryData, "videos">): VideoEntry | undefined {
  const made = videos.filter((entry) => entry.error === null && asObject(entry.spec).format === formatId);
  const finished = made.filter((entry) => entry.draftReason === null);
  return finished.find((entry) => entry.source === "template") ?? finished[0] ?? made[0];
}
