import { Player, type PlayerRef } from "@remotion/player";
import { Video } from "@sve/studio/video";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";
import { sectionsOf, type SectionKind } from "../lib/sections";
import type { OpenedVideo } from "../lib/use-preview";

/** Same rate as a final render. */
const FPS = 60;
const WIDTH = 1080;
const HEIGHT = 1920;

const SECTION_STYLE: Record<SectionKind, { label: string; className: string }> = {
  hook: { label: "Hook", className: "bg-toon-yellow text-black" },
  rewind: { label: "Rewind", className: "bg-white text-black" },
  action: { label: "Action", className: "bg-toon-blue text-white" },
  push: { label: "Zoom", className: "bg-toon-cyan text-black" },
  tension: { label: "Tension", className: "bg-toon-orange text-black" },
  finale: { label: "Finale", className: "bg-toon-green text-black" },
};

/** Player with the component the renderer uses, so what you see is what renders. */
export function Preview({ video, audioSrc, startSec }: { video: OpenedVideo; audioSrc: string | undefined; startSec: number }) {
  const player = useRef<PlayerRef>(null);
  const { spec, skin, session } = video;
  const { durationSec } = session.timeline;
  const durationInFrames = Math.max(1, Math.ceil(durationSec * FPS));
  const [initialFrame] = useState(() => Math.min(durationInFrames - 1, Math.round(startSec * FPS)));
  const [frame, setFrame] = useState(initialFrame);
  const sections = useMemo(() => sectionsOf(session), [session]);
  const inputProps = useMemo(() => ({ spec, skin, fps: FPS, ...(audioSrc ? { audioSrc } : {}) }), [spec, skin, audioSrc]);

  useEffect(() => {
    const current = player.current;
    if (!current) return undefined;
    const onFrame = (event: { detail: { frame: number } }): void => setFrame(event.detail.frame);
    current.addEventListener("frameupdate", onFrame);
    return () => current.removeEventListener("frameupdate", onFrame);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col items-center gap-3">
      <div className="composition-preview min-h-0 flex-1 overflow-hidden rounded-2xl shadow-float ring-1 ring-white/10" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
        <Player
          ref={player}
          component={Video}
          inputProps={inputProps}
          durationInFrames={durationInFrames}
          fps={FPS}
          initialFrame={initialFrame}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          style={{ width: "100%", height: "100%" }}
          controls
          clickToPlay
          spaceKeyToPlayOrPause
          acknowledgeRemotionLicense
        />
      </div>
      <div className="w-full max-w-3xl">
        <div className="relative flex h-8 w-full overflow-hidden rounded-xl ring-1 ring-white/10">
          {sections.map(({ kind, fromSec, toSec }) => {
            const style = SECTION_STYLE[kind];
            const label = `${style.label}: ${(toSec - fromSec).toFixed(1)}s`;
            return (
              <button
                key={fromSec}
                type="button"
                title={label}
                aria-label={`Go to ${label}`}
                onClick={() => player.current?.seekTo(Math.round(fromSec * FPS))}
                style={{ flexGrow: toSec - fromSec }}
                className={cn("min-w-0 basis-0 truncate border-r border-black/30 text-left text-[0.7rem] font-semibold opacity-85 transition-opacity last:border-r-0 hover:opacity-100", toSec - fromSec > durationSec * 0.06 && "px-2", style.className)}
              >
                {toSec - fromSec > durationSec * 0.06 && style.label}
              </button>
            );
          })}
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_rgb(0_0_0/0.8)]" style={{ left: `${(frame / durationInFrames) * 100}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[0.7rem] text-muted-foreground tabular-nums">
          <span>
            {(frame / FPS).toFixed(1)}s / {durationSec.toFixed(1)}s
          </span>
          <span>
            {FPS} fps · {durationInFrames} frames
          </span>
        </div>
      </div>
    </div>
  );
}
