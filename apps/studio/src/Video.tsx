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

export function openVideo({ spec, skin }: VideoProps): Session {
  return getFormat(spec.format).open(spec.params, spec.seed, dressSkin(skin, spec), spec.coldOpen);
}

async function loadImage(path: string): Promise<[string, HTMLImageElement]> {
  const image = new Image();
  image.src = staticFile(path);
  await image.decode();
  return [path, image];
}

async function loadSprites(paths: Iterable<string>): Promise<SpriteBank> {
  await Promise.all(
    FONT_FILES.map(async (font) => {
      const face = new FontFace(font.family, `url(${staticFile(font.path)})`, { weight: font.weight });
      document.fonts.add(await face.load());
    }),
  );
  return new SpriteBank(new Map(await Promise.all([...new Set(paths)].map(loadImage))));
}

export const Video: React.FC<VideoProps> = (props) => {
  const { spec, skin, expectedDurationSec, audioSrc } = props;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sprites, setSprites] = useState<SpriteBank | null>(null);
  const [handle] = useState(() => delayRender("Loading sprites and fonts"));

  const session = useMemo(() => {
    const opened = openVideo({ spec, skin, fps });
    if (expectedDurationSec !== undefined && Math.abs(opened.timeline.durationSec - expectedDurationSec) > 1e-6) {
      throw new Error("Simulation diverged between Node and the browser; audio would be out of sync");
    }
    return opened;
  }, [spec, skin, fps, expectedDurationSec]);

  useEffect(() => {
    const paths = skin.factions.map((faction) => spritePath(faction.sprite)).filter((path) => path !== undefined);
    loadSprites([...paths, ...session.assets]).then(setSprites).catch(cancelRender);
  }, [skin, session]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !sprites) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    session.draw(ctx, sprites, frame / fps);
    continueRender(handle);
  }, [frame, fps, session, sprites, handle]);

  return (
    <AbsoluteFill>
      <canvas ref={canvasRef} width={width} height={height} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
