import type { FormatHandle } from "./session";
import { sealFormat } from "./session";
import { dice } from "./dice";
import { flag } from "./flag";
import { evolve } from "./evolve";
import { grove } from "./grove";
import { mathrace } from "./mathrace";
import { maze } from "./maze";
import { merge } from "./merge";
import { springs } from "./springs";
import { strings } from "./strings";
import { swarm } from "./swarm";
import { territory } from "./territory";
import { voxel } from "./voxel";

/** Every available format. Register new ones here. */
export const FORMATS: readonly FormatHandle[] = [
  sealFormat(swarm),
  sealFormat(strings),
  sealFormat(territory),
  sealFormat(mathrace),
  sealFormat(merge),
  sealFormat(springs),
  sealFormat(flag),
  sealFormat(dice),
  sealFormat(maze),
  sealFormat(grove),
  sealFormat(voxel),
  sealFormat(evolve),
];

export function getFormat(id: string): FormatHandle {
  const format = FORMATS.find((candidate) => candidate.id === id);
  if (!format) throw new Error(`Unknown format "${id}". Available: ${FORMATS.map((entry) => entry.id).join(", ")}`);
  return format;
}
