import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf, type LibraryData, type VideoEntry } from "./api";
import type { VideoDocument } from "./document";
import { asObject, sameJson } from "./json";
import type { PreviewState } from "./use-preview";

/**
 * `draft`: kept, but it cannot be published yet. `choice`: a shared skin
 * changed and the user must say whether the other videos change too.
 */
export type SaveStatus = "saved" | "saving" | "draft" | "invalid" | "choice" | "conflict" | "failed";

export interface SaveState {
  status: SaveStatus;
  /** What keeps the video from being saved or published. */
  reason: string | null;
  /** Other videos that use the edited skin. */
  sharedWith: string[];
  /** Applies the skin edits to every video that uses it. */
  updateShared: () => void;
  retry: () => void;
}

const DEBOUNCE_MS = 500;

/** Writes each document that runs, one request at a time, and never over someone else's change. */
export function useAutosave({ entry, document, preview, library, onSaved }: {
  entry: VideoEntry;
  document: VideoDocument;
  preview: PreviewState;
  library: LibraryData;
  onSaved: () => void;
}): SaveState {
  const skinId = String(document.spec.skin);
  const skinFile = library.skins.find(({ id }) => id === skinId);
  const [saved, setSaved] = useState({ document, reason: entry.draftReason, revision: entry.revision, skin: { id: skinId, revision: skinFile?.revision ?? null } });
  const [failure, setFailure] = useState<{ document: VideoDocument; status: "conflict" | "failed" | "choice"; reason: string } | null>(null);
  const [consent, setConsent] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const clean = sameJson(document.spec, saved.document.spec) && sameJson(document.skin, saved.document.skin);
  const skinChanged = !skinFile || !sameJson(skinFile.skin, document.skin);
  const sharedWith = skinChanged && skinFile ? skinFile.usedBy.filter((id) => id !== entry.id) : [];
  const undecided = sharedWith.length > 0 && consent !== skinId;
  const runs = preview.video?.document === document && preview.error === null;
  const failed = failure?.document === document;
  const shouldSave = !clean && runs && !undecided && !failed && !sending;

  useEffect(() => {
    if (!shouldSave) return undefined;
    const timer = setTimeout(() => {
      setSending(true);
      // A skin picked in this session was read with the current library; an edited one keeps the revision it was opened with.
      const skinRevision = saved.skin.id === skinId ? saved.skin.revision : (skinFile?.revision ?? null);
      api
        .save(entry.id, { spec: document.spec, ...(skinChanged ? { skin: document.skin } : {}), revision: saved.revision, skinRevision, confirmShared: consent === skinId })
        .then((result) => {
          if (!mounted.current) return;
          setSaved({ document, reason: result.reason, revision: result.revision, skin: { id: skinId, revision: result.skinRevision } });
          setFailure(null);
          onSaved();
        })
        .catch((error: unknown) => {
          if (!mounted.current) return;
          const code = error instanceof ApiError ? error.code : undefined;
          setFailure({ document, status: code === "conflict" ? "conflict" : code === "shared" ? "choice" : "failed", reason: messageOf(error) });
          if (code === "shared") setConsent(null);
        })
        .finally(() => setSending(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [shouldSave, document]);

  const status: SaveStatus = clean
    ? saved.reason === null ? "saved" : "draft"
    : preview.error !== null
      ? "invalid"
      : failed
        ? failure.status
        : undecided && !preview.busy
          ? "choice"
          : "saving";
  return {
    status,
    reason: status === "draft" ? saved.reason : status === "invalid" ? preview.error : failed ? failure.reason : null,
    sharedWith,
    updateShared: useCallback(() => {
      setFailure(null);
      setConsent(skinId);
    }, [skinId]),
    retry: useCallback(() => setFailure(null), []),
  };
}

/** The document an entry opens with. */
export const documentOf = (entry: VideoEntry, library: LibraryData): VideoDocument => {
  const spec = asObject(entry.spec);
  return { spec, skin: asObject(entry.skin ?? library.skins.find(({ id }) => id === spec.skin)?.skin) };
};
