import { defineFormat } from "../contract";
import { drawVoxelHud, drawVoxelWorld } from "./scene";
import { simulateVoxel, voxelParamsSchema, type VoxelParams, type VoxelResult } from "./simulate";

/** Loose cubes stick to a rolling clump until it turns out to be an animal. */
export const voxel = defineFormat<VoxelParams, VoxelResult>({
  id: "voxel",
  name: "Voxel roll-up",
  summary: "Loose cubes roll together and become an animal.",
  references: ["Dg5fmwRBf-L"],
  factions: { min: 1, max: 1 },
  uses: {
    theme: ["accent", "text", "font"],
    copy: ["title", "subtitle", "handle"],
  },
  paramsSchema: voxelParamsSchema,
  stage: { x: 0, y: 0, width: 1080, height: 1920 },
  simulate: simulateVoxel,
  score: () => 0,
  // The 3D camera already follows and orbits; a cold open would spoil the answer.
  direct: (result) => ({
    beats: [{ fromSec: result.buildSec - 1, toSec: result.decidedSec, speed: 0.8, tension: true }],
    shake: { victory: 10 },
  }),
  drawWorld: drawVoxelWorld,
  drawHud: drawVoxelHud,
  describe: () => ({
    title: "What will it become?",
    description: "Comment your guess before the last cube lands.",
    hashtags: ["#voxel", "#3d", "#satisfying", "#shorts"],
  }),
});
