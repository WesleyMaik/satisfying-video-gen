import type { SeedReport, Session } from "@sve/formats";
import { loadSprites, openVideo } from "@sve/studio/video";
import { useEffect, useMemo, useRef, useState } from "react";
import { messageOf } from "./api";
import { parseDocument, runKeyOf, type ParsedDocument, type ParseResult, type VideoDocument } from "./document";
import { evaluate } from "./engine";

export interface OpenedVideo extends ParsedDocument {
  /** The raw document this run came from; saving waits for it. */
  document: VideoDocument;
  session: Session;
  report: SeedReport;
}

export interface PreviewState {
  parse: ParseResult;
  /** Last document that ran; stays on screen while a newer one is invalid. */
  video: OpenedVideo | null;
  busy: boolean;
  /** Why the current document cannot run. */
  error: string | null;
}

const DEBOUNCE_MS = 250;

const nextPaint = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

/** Opens a document for the player after a worker proved that it runs. */
export function usePreview(document: VideoDocument): PreviewState {
  const parse = useMemo(() => parseDocument(document), [document]);
  const [state, setState] = useState<{ document: VideoDocument; video: OpenedVideo | null; error: string | null } | null>(null);
  const known = useRef<{ key: string; report: SeedReport } | null>(null);

  useEffect(() => {
    if (!parse.ok) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const { spec, skin } = parse.parsed;
    const run = async (): Promise<void> => {
      const key = runKeyOf(parse.parsed);
      const report = known.current?.key === key ? known.current.report : await evaluate(parse.parsed, signal);
      known.current = { key, report };
      // The run repeats here because a session cannot cross from a worker; let "Simulating" show first.
      await nextPaint();
      if (signal.aborted) return;
      const session = openVideo({ spec, skin });
      await loadSprites(skin, session);
      if (!signal.aborted) setState({ document, error: null, video: { document, spec, skin, session, report } });
    };
    const timer = setTimeout(() => {
      run().catch((error: unknown) => {
        if (!signal.aborted) setState((current) => ({ document, video: current?.video ?? null, error: messageOf(error) }));
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [document, parse]);

  const settled = state?.document === document;
  return {
    parse,
    video: state?.video ?? null,
    busy: parse.ok && !settled,
    error: parse.ok ? (settled ? (state?.error ?? null) : null) : parse.error,
  };
}
