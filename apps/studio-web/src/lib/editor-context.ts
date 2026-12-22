import { createContext, useContext } from "react";
import type { LibraryData } from "./api";
import type { VideoDocument } from "./document";
import type { Path } from "./json";
import type { SaveState } from "./use-autosave";
import type { OpenedVideo } from "./use-preview";

export interface EditorContextValue {
  id: string;
  document: VideoDocument;
  library: LibraryData;
  /** Last version that ran. */
  video: OpenedVideo | null;
  save: SaveState;
  /** Writes one spec field; `undefined` removes the override. */
  setSpec: (path: Path, value: unknown) => void;
  setSkin: (path: Path, value: unknown) => void;
  replace: (update: (document: VideoDocument) => VideoDocument) => void;
  /** Reloads files and lists from disk. */
  refresh: () => void;
}

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("useEditor needs an EditorContext");
  return value;
}
