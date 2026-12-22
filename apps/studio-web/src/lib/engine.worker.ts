import { mineSeed } from "@sve/cli/mine";
import { dressSkin, getFormat, type SeedReport } from "@sve/formats";
import type { ParsedDocument } from "./document";

export type EngineRequest = { type: "evaluate"; document: ParsedDocument } | { type: "mine"; document: ParsedDocument; indexes: number[] };
export type EngineReply = { type: "report"; report: SeedReport } | { type: "done" } | { type: "error"; message: string };

const reply = (message: EngineReply): void => self.postMessage(message);

self.onmessage = ({ data }: MessageEvent<EngineRequest>) => {
  const { spec, skin } = data.document;
  try {
    const dressed = dressSkin(skin, spec);
    if (data.type === "evaluate") reply({ type: "report", report: getFormat(spec.format).evaluate(spec, dressed) });
    else for (const index of data.indexes) reply({ type: "report", report: mineSeed(spec, dressed, index) });
    reply({ type: "done" });
  } catch (error) {
    reply({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
