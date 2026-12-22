import type { SongAnalysis } from "@sve/audio";
import type { LibraryData, RenderTask, SaveRequest, SaveResult, SongFile, SoundFile, UploadedImage } from "@sve/studio-server/types";

export type { LibraryData, OutputFile, RenderTask, SaveResult, SkinEntry, SongFile, SoundFile, UploadedImage, VideoEntry } from "@sve/studio-server/types";

/** Carries the server's message, and the code that tells the UI how to help. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const { error, code } = (body ?? {}) as { error?: unknown; code?: unknown };
  throw new ApiError(
    typeof error === "string" ? error : `The Studio server answered ${response.status}. Is it running?`,
    response.status,
    typeof code === "string" ? code : undefined,
  );
}

const json = (method: string, body: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
  ...(signal ? { signal } : {}),
});

export interface UploadForm {
  file: File;
  name: string;
}

const upload = (form: UploadForm): RequestInit => {
  const body = new FormData();
  for (const [key, value] of Object.entries(form)) body.set(key, value as string | File);
  return { method: "POST", body };
};

export const api = {
  library: () => request<LibraryData>("/api/library"),
  create: (spec: unknown, skin?: unknown) => request<SaveResult>("/api/videos", json("POST", { spec, skin })),
  save: (id: string, body: SaveRequest) => request<SaveResult>(`/api/videos/${id}`, json("PUT", body)),
  remove: (id: string) => request<unknown>(`/api/videos/${id}`, { method: "DELETE" }),
  discardDraft: (id: string) => request<unknown>(`/api/videos/${id}/draft`, { method: "DELETE" }),
  audio: (spec: unknown, skin: unknown, signal: AbortSignal) => request<{ url: string }>("/api/audio", json("POST", { spec, skin }, signal)),
  uploadImage: (skinId: string, form: UploadForm) => request<UploadedImage>(`/api/skins/${skinId}/images`, upload(form)),
  uploadSound: (form: UploadForm) => request<SoundFile>("/api/sounds", upload(form)),
  uploadSong: (form: UploadForm) => request<SongFile>("/api/songs", upload(form)),
  songAnalysis: (id: string) => request<SongAnalysis>(`/api/songs/${encodeURIComponent(id)}/analysis`),
  render: (id: string, draft: boolean) => request<RenderTask>("/api/renders", json("POST", { id, draft })),
  cancelRender: (id: string) => request<unknown>(`/api/renders/${id}`, { method: "DELETE" }),
  clearRenders: () => request<unknown>("/api/renders/clear", { method: "POST" }),
};

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
