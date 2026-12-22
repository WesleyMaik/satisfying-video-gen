import { dressSkin, getFormat, type Session, type VideoSpec } from "@sve/formats";
import { FONT_FILES, SpriteBank } from "@sve/render";
import { spritePath, type Skin } from "@sve/skins";
import { useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type VideoProps = {
  spec: VideoSpec;
  skin: Skin;
  fps: number;
  /** Duration computed by the CLI; a mismatch means the engines diverged. */
  expectedDurationSec?: number;
  /** Soundtrack as a URL, for previews in the studio. */
  audioSrc?: string;
};

const opened = new WeakMap<VideoSpec, { skin: Skin; session: Session }>();

/** Simulates once per spec and skin object: the Studio and its player share the run. */
export function openVideo({ spec, skin }: Pick<VideoProps, "spec" | "skin">): Session {
  const known = opened.get(spec);
  if (known?.skin === skin) return known.session;
  const session = getFormat(spec.format).open(spec, dressSkin(skin, spec));
  opened.set(spec, { skin, session });
  return session;
}

async function loadImage(path: string): Promise<[string, HTMLImageElement]> {
  const image = new Image();
  image.src = staticFile(path);
  await image.decode();
  return [path, image];
}

let fonts: Promise<unknown> | undefined;

const loadFonts = (): Promise<unknown> =>
  (fonts ??= Promise.all(
    FONT_FILES.map(async (font) => {
      const face = new FontFace(font.family, `url(${staticFile(font.path)})`, { weight: font.weight });
      document.fonts.add(await face.load());
    }),
  ));

/** Loads the fonts and every picture a video draws. */
export async function loadSprites(skin: Skin, session: Session): Promise<SpriteBank> {
  const paths = [...skin.factions.map((faction) => spritePath(faction.sprite)).filter((path) => path !== undefined), ...session.assets];
  await loadFonts();
  return new SpriteBank(new Map(await Promise.all([...new Set(paths)].map(loadImage))));
}

export const Video: React.FC<VideoProps> = (props) => {
  const { spec, skin, expectedDurationSec, audioSrc } = props;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{ session: Session; sprites: SpriteBank } | null>(null);
  const [handle] = useState(() => delayRender("Loading sprites and fonts"));

  const session = useMemo(() => {
    const video = openVideo({ spec, skin });
    if (expectedDurationSec !== undefined && Math.abs(video.timeline.durationSec - expectedDurationSec) > 1e-6) {
      throw new Error("Simulation diverged between Node and the browser; audio would be out of sync");
    }
    return video;
  }, [spec, skin, expectedDurationSec]);

  useEffect(() => {
    loadSprites(skin, session)
      .then((sprites) => setLoaded({ session, sprites }))
      .catch(cancelRender);
  }, [skin, session]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    // Sprites of an earlier skin would miss pictures the new one draws.
    if (!ctx || loaded?.session !== session) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    session.draw(ctx, loaded.sprites, frame / fps);
    continueRender(handle);
  }, [frame, fps, session, loaded, handle]);

  return (
    <AbsoluteFill>
      <canvas ref={canvasRef} width={width} height={height} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
