import type { FormatHandle } from "@sve/formats";
import { asObject } from "./json";

export const factionCount = (skin: unknown): number => {
  const { factions } = asObject(skin);
  return Array.isArray(factions) ? factions.length : 0;
};

/** `2 to 8 factions`, for a format. */
export const factionRange = ({ factions: { min, max } }: Pick<FormatHandle, "factions">): string =>
  min === max ? `${min} ${min === 1 ? "faction" : "factions"}` : `${min} to ${max} factions`;

/** Whether a skin has as many factions as a format supports. */
export const fitsFormat = (skin: unknown, { factions }: Pick<FormatHandle, "factions">): boolean => {
  const count = factionCount(skin);
  return count >= factions.min && count <= factions.max;
};
