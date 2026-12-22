import { firstEventIndex, type SimEvent, type Vec2 } from "@sve/core";
import type { Beat, Caption, ColdOpen } from "@sve/director";
import type { Recording } from "@sve/sim";

/** Follows the (x, y) pair stored at `channel` of a recording. */
export const follow = (recording: Recording, channel: number) => (simSec: number): Vec2 => ({
  x: recording.sample(simSec, channel),
  y: recording.sample(simSec, channel + 1),
});

export const fixed = (x: number, y: number) => (): Vec2 => ({ x, y });

/** Slow motion push-in on the instant that decides the outcome. */
export function decisiveBeat(decidedSec: number, focus: (simSec: number) => Vec2, options: Partial<Beat> = {}): Beat {
  return {
    fromSec: Math.max(0, decidedSec - 0.8),
    toSec: decidedSec + 0.15,
    speed: 0.35,
    zoom: 1.7,
    spotlight: 0.35,
    focus,
    ...options,
  };
}

/** Glimpse of a decisive instant followed by the rewind to the start. */
export function glimpse(atSec: number, focus: (simSec: number) => Vec2, caption: Caption, zoom = 2): ColdOpen {
  return {
    atSec: Math.max(0, atSec),
    holdSec: 1.9,
    zoom,
    focus,
    caption,
    rewindCaption: { text: "HOW DID IT GET HERE?", sub: "rewinding..." },
  };
}

/** Iterates events in `(simSec - windowSec, simSec]`, for closed-form effects. */
export function* recentEvents(events: readonly SimEvent[], simSec: number, windowSec: number): Generator<{ event: SimEvent; ageSec: number; index: number }> {
  for (let index = firstEventIndex(events, simSec - windowSec); index < events.length; index += 1) {
    const event = events[index];
    if (!event || event.timeSec > simSec) return;
    yield { event, ageSec: simSec - event.timeSec, index };
  }
}
