import { loadSprites } from "@sve/studio/video";
import { useEffect, useRef, useState } from "react";
import { messageOf } from "../lib/api";
import type { OpenedVideo } from "../lib/use-preview";
import { Notice } from "./controls";

const WIDTH = 1080;
const HEIGHT = 1920;
const FRAMES = 24;
const TILE_SCALE = 0.25;

/** Contact sheet at the same instants as `npm run cli -- sheet`. */
export function Sheet({ video, onSeek }: { video: OpenedVideo; onSeek: (sec: number) => void }) {
  const { session, skin } = video;
  const grid = useRef<HTMLUListElement>(null);
  const [error, setError] = useState<string | null>(null);
  const times = Array.from({ length: FRAMES }, (_, index) => (session.timeline.durationSec * (index + 0.5)) / FRAMES);

  useEffect(() => {
    let active = true;
    const draw = async (): Promise<void> => {
      const sprites = await loadSprites(skin, session);
      const full = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
      const ctx = full.getContext("2d");
      const tiles = [...(grid.current?.querySelectorAll("canvas") ?? [])];
      if (!ctx) throw new Error("This browser cannot draw on a canvas");
      for (const [index, tile] of tiles.entries()) {
        // One tile per frame keeps the page responsive.
        await new Promise(requestAnimationFrame);
        if (!active) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        session.draw(ctx, sprites, times[index] ?? 0);
        const target = tile.getContext("2d");
        if (target) target.imageSmoothingQuality = "high";
        target?.drawImage(full, 0, 0, tile.width, tile.height);
      }
    };
    setError(null);
    draw().catch((cause: unknown) => {
      if (active) setError(messageOf(cause));
    });
    return () => {
      active = false;
    };
  }, [session, skin]);

  return (
    <div className="h-full overflow-y-auto">
      {error && <Notice tone="error">{error}</Notice>}
      <ul ref={grid} className="mx-auto grid max-w-5xl grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2 p-1">
        {times.map((sec) => (
          <li key={sec}>
            <button
              type="button"
              aria-label={`Play from ${sec.toFixed(1)}s`}
              onClick={() => onSeek(sec)}
              className="group relative block w-full overflow-hidden rounded-xl border border-border outline-none hover:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <canvas width={WIDTH * TILE_SCALE} height={HEIGHT * TILE_SCALE} className="block w-full bg-surface-2" />
              <span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/70 px-1.5 font-mono text-[0.65rem] text-white tabular-nums">{sec.toFixed(1)}s</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
