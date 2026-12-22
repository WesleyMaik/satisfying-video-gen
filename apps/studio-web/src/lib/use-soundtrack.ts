import { useEffect, useState } from "react";
import { api, messageOf } from "./api";
import { runKeyOf } from "./document";
import type { OpenedVideo } from "./use-preview";

export interface SoundtrackState {
  /** Undefined until the sound matches the picture; silence beats wrong sound. */
  src: string | undefined;
  error: string | null;
}

const DEBOUNCE_MS = 600;

/** Asks the server for the soundtrack of the video on screen, again after each audible change. */
export function useSoundtrack(video: OpenedVideo | null, soundFiles: string): SoundtrackState {
  const key = video ? JSON.stringify([runKeyOf(video), video.spec.audio, video.skin.audio, soundFiles]) : null;
  const [state, setState] = useState<SoundtrackState & { key: string | null }>({ key: null, src: undefined, error: null });
  useEffect(() => {
    if (!video || key === null) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .audio(video.document.spec, video.document.skin, controller.signal)
        .then(({ url }) => setState({ key, src: url, error: null }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setState({ key, src: undefined, error: messageOf(error) });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // The key holds every audible part of the video; its identity changes with text too.
  }, [key]);
  return state.key === key ? state : { src: undefined, error: null };
}
