import type { SeedReport } from "@sve/formats";
import type { ParsedDocument } from "./document";
import type { EngineReply, EngineRequest } from "./engine.worker";

/** A parameter can make a run endless; the worker is ended instead of the tab. */
const RUN_LIMIT_MS = 30_000;

function runWorker(request: EngineRequest, onReport: (report: SeedReport) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    let timer: ReturnType<typeof setTimeout>;
    const finish = (settle: () => void): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      settle();
    };
    const abort = (): void => finish(() => reject(new DOMException("Aborted", "AbortError")));
    const watch = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(() => reject(new Error("The simulation took too long. Check the parameters."))), RUN_LIMIT_MS);
    };
    worker.onmessage = ({ data }: MessageEvent<EngineReply>) => {
      watch();
      if (data.type === "report") onReport(data.report);
      else if (data.type === "done") finish(resolve);
      else finish(() => reject(new Error(data.message)));
    };
    worker.onerror = (event) => finish(() => reject(new Error(event.message || "The simulation worker failed")));
    signal?.addEventListener("abort", abort);
    watch();
    if (signal?.aborted) abort();
    else worker.postMessage(request);
  });
}

/** Simulates away from the page, to learn whether a document runs and how long it lasts. */
export async function evaluate(document: ParsedDocument, signal?: AbortSignal): Promise<SeedReport> {
  let result: SeedReport | undefined;
  await runWorker({ type: "evaluate", document }, (report) => (result = report), signal);
  if (!result) throw new Error("The simulation returned no report");
  return result;
}

/** Simulates `count` seeds on a few cores and reports each one as it ends. */
export async function mineSeeds(document: ParsedDocument, count: number, onReport: (report: SeedReport) => void, signal: AbortSignal): Promise<void> {
  const workers = Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2)));
  await Promise.all(
    Array.from({ length: workers }, (_, worker) => {
      const indexes = Array.from({ length: count }, (_, index) => index).filter((index) => index % workers === worker);
      return runWorker({ type: "mine", document, indexes }, onReport, signal);
    }),
  );
}
