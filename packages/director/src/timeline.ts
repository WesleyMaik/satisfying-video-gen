import { clamp, easeInOutCubic, envelope, progress, type SimEvent } from "@sve/core";
import type { Beat, ColdOpen, Direction } from "./direction";

const STEP_SEC = 1 / 240;
const REWIND_SEC = 1.15;
const RAMP_SEC = 0.35;
const COLD_OPEN_SPEED = 0.12;

export type Phase = "coldOpen" | "rewind" | "main";

/** Where a video instant falls in the edit. */
export interface Located {
  phase: Phase;
  /** Simulation time shown on screen. */
  simSec: number;
  /** Progress through the current phase in [0, 1]. */
  phaseProgress: number;
}

/** Bidirectional mapping between video time and simulation time. */
export interface Timeline {
  durationSec: number;
  mainStartSec: number;
  coldOpen: ColdOpen | undefined;
  beats: readonly Beat[];
  locate(videoSec: number): Located;
  /** Video time at which a simulation instant plays in the main pass. */
  videoTimeOf(simSec: number): number;
}

function speedAt(beats: readonly Beat[], simSec: number): number {
  let speed = 1;
  for (const beat of beats) {
    if (beat.speed === undefined) continue;
    const ramp = Math.min(RAMP_SEC, (beat.toSec - beat.fromSec) / 2);
    const weight = envelope(simSec, beat.fromSec, beat.toSec, ramp, ramp);
    speed = Math.min(speed, 1 + (beat.speed - 1) * weight);
  }
  return speed;
}

/**
 * Integrates the speed curve of a direction into a lookup table, so slow
 * motion ramps smoothly and audio can be placed at exact video times.
 *
 * @param simDurationSec - Length of the simulation, including its tail.
 */
export function buildTimeline(simDurationSec: number, direction: Direction): Timeline {
  const steps = Math.ceil(simDurationSec / STEP_SEC);
  const videoAt = new Float64Array(steps + 1);
  const freezes = direction.beats
    .filter((beat) => (beat.freezeSec ?? 0) > 0)
    .map((beat) => ({ step: Math.round((beat.freezeAtSec ?? beat.fromSec) / STEP_SEC), sec: beat.freezeSec ?? 0 }));

  for (let i = 1; i <= steps; i += 1) {
    let next = (videoAt[i - 1] ?? 0) + STEP_SEC / speedAt(direction.beats, i * STEP_SEC);
    for (const freeze of freezes) if (freeze.step === i) next += freeze.sec;
    videoAt[i] = next;
  }

  const { coldOpen } = direction;
  const mainStartSec = coldOpen ? coldOpen.holdSec + REWIND_SEC : 0;
  const mainDurationSec = videoAt[steps] ?? 0;

  const simTimeOf = (mainSec: number): number => {
    let low = 0;
    let high = steps;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((videoAt[middle] ?? 0) <= mainSec) low = middle;
      else high = middle - 1;
    }
    const from = videoAt[low] ?? 0;
    const to = videoAt[Math.min(steps, low + 1)] ?? from;
    const frozen = to - from > STEP_SEC * 40;
    const fraction = to > from && !frozen ? (mainSec - from) / (to - from) : 0;
    return Math.min(simDurationSec, (low + clamp(fraction, 0, 1)) * STEP_SEC);
  };

  return {
    durationSec: mainStartSec + mainDurationSec,
    mainStartSec,
    coldOpen,
    beats: direction.beats,
    locate(videoSec) {
      if (coldOpen && videoSec < coldOpen.holdSec) {
        return {
          phase: "coldOpen",
          simSec: Math.min(simDurationSec, coldOpen.atSec + videoSec * COLD_OPEN_SPEED),
          phaseProgress: videoSec / coldOpen.holdSec,
        };
      }
      if (coldOpen && videoSec < mainStartSec) {
        const t = progress(videoSec, coldOpen.holdSec, mainStartSec);
        const from = coldOpen.atSec + coldOpen.holdSec * COLD_OPEN_SPEED;
        return { phase: "rewind", simSec: from * (1 - easeInOutCubic(t)), phaseProgress: t };
      }
      const mainSec = videoSec - mainStartSec;
      return {
        phase: "main",
        simSec: simTimeOf(mainSec),
        phaseProgress: clamp(mainSec / Math.max(mainDurationSec, 1e-6), 0, 1),
      };
    },
    videoTimeOf(simSec) {
      const position = clamp(simSec / STEP_SEC, 0, steps);
      const index = Math.floor(position);
      const from = videoAt[index] ?? 0;
      const to = videoAt[Math.min(steps, index + 1)] ?? from;
      const frozen = to - from > STEP_SEC * 40;
      return mainStartSec + from + (frozen ? 0 : (to - from) * (position - index));
    },
  };
}

/** Re-times a simulation log to video time for the soundtrack. */
export function retimeEvents(events: readonly SimEvent[], timeline: Timeline): SimEvent[] {
  return events.map((event) => ({ ...event, timeSec: timeline.videoTimeOf(event.timeSec) }));
}
