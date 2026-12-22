import { videoSpecSchema } from "@sve/formats";
import { parseSkin } from "@sve/skins";
import { Composition } from "remotion";
import defaultSkin from "../../../skins/elements.json";
import { openVideo, Video, type VideoProps } from "./Video";

const defaultProps: VideoProps = {
  spec: videoSpecSchema.parse({ id: "preview", format: "swarm", skin: "elements", seed: "preview-1" }),
  skin: parseSkin(defaultSkin, "elements.json"),
  fps: 60,
};

/** One composition renders every format; the props decide which video it is. */
export const Root: React.FC = () => (
  <Composition
    id="Video"
    component={Video}
    width={1080}
    height={1920}
    fps={60}
    durationInFrames={600}
    defaultProps={defaultProps}
    calculateMetadata={({ props }: { props: VideoProps }) => ({
      fps: props.fps,
      durationInFrames: Math.ceil(openVideo(props).timeline.durationSec * props.fps),
    })}
  />
);
