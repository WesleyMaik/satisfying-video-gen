import { clamp, easeOutCubic, envelope, firstEventIndex, lerp, type SimEvent, type Vec2 } from "@sve/core";
import type { Beat, Caption, Direction } from "./direction";
import type { Timeline } from "./timeline";

const ATTACK_SEC = 0.55;
const RELEASE_SEC = 0.7;
const SHAKE_DECAY_SEC = 0.28;

/** Everything the renderer needs to frame one instant. */
export interface CameraState {
  zoom: number;
  /** Frame point the camera looks at. */
  focus: Vec2;
  /** How strongly the focus is pulled to the stage center, in [0, 1]. */
  pull: number;
  shake: Vec2;
  spotlight: number;
  caption: (Caption & { opacity: number; ageSec: number }) | undefined;
}

export interface Stage {
  x: number;
  y: number;
  width: number;
  height: number;
}

function beatWindow(beat: Beat, timeline: Timeline): { start: number; end: number } {
  return { start: timeline.videoTimeOf(beat.fromSec), end: timeline.videoTimeOf(beat.toSec) };
}

function shakeAt(events: readonly SimEvent[], weights: Partial<Record<string, number>>, simSec: number): Vec2 {
  let energy = 0;
  for (let i = firstEventIndex(events, simSec - SHAKE_DECAY_SEC); i < events.length; i += 1) {
    const event = events[i];
    if (!event || event.timeSec > simSec) break;
    const weight = weights[event.type];
    if (!weight) continue;
    energy += weight * event.intensity * (1 - (simSec - event.timeSec) / SHAKE_DECAY_SEC) ** 2;
  }
  const amplitude = Math.min(26, energy);
  return {
    x: Math.sin(simSec * 97) * amplitude,
    y: Math.cos(simSec * 83 + 1.3) * amplitude,
  };
}

/**
 * Resolves the camera for one video instant. Moves are eased in video time,
 * so a push-in keeps its pace even while the simulation runs in slow motion.
 */
export function cameraAt(
  timeline: Timeline,
  direction: Direction,
  events: readonly SimEvent[],
  stage: Stage,
  videoSec: number,
): CameraState {
  const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
  const { phase, simSec, phaseProgress } = timeline.locate(videoSec);
  const idle: CameraState = {
    zoom: 1,
    focus: center,
    pull: 0,
    shake: phase === "main" ? shakeAt(events, direction.shake ?? {}, simSec) : { x: 0, y: 0 },
    spotlight: 0,
    caption: undefined,
  };

  if (timeline.coldOpen && phase !== "main") {
    const { coldOpen } = timeline;
    const weight =
      phase === "coldOpen" ? easeOutCubic(clamp(videoSec / 0.5, 0, 1)) : 1 - clamp(phaseProgress / 0.25, 0, 1);
    const caption = phase === "coldOpen" ? coldOpen.caption : coldOpen.rewindCaption;
    const ageSec = phase === "coldOpen" ? videoSec : videoSec - coldOpen.holdSec;
    const drift = phase === "coldOpen" ? 0.1 * phaseProgress : 0;
    return {
      ...idle,
      zoom: lerp(1, coldOpen.zoom * (1 + drift), weight),
      focus: coldOpen.focus(simSec),
      pull: weight,
      spotlight: 0.72 * weight,
      // The first frame doubles as the cover image, so its caption is already fully visible.
      caption: { ...caption, opacity: 1, ageSec: phase === "coldOpen" ? ageSec + 1 : ageSec },
    };
  }

  let strongest = 0;
  let state = idle;
  for (const beat of direction.beats) {
    const { start, end } = beatWindow(beat, timeline);
    const weight = envelope(videoSec, start, end, Math.min(ATTACK_SEC, (end - start) / 2), Math.min(RELEASE_SEC, (end - start) / 2));
    if (weight <= strongest) continue;
    strongest = weight;
    state = {
      ...idle,
      zoom: lerp(1, beat.zoom ?? 1, weight),
      focus: beat.focus?.(simSec) ?? center,
      pull: beat.focus ? weight : 0,
      spotlight: (beat.spotlight ?? 0) * weight,
      caption: beat.caption ? { ...beat.caption, opacity: weight, ageSec: videoSec - start } : undefined,
    };
  }
  return state;
}
