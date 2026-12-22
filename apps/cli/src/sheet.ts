import { execFileSync } from "node:child_process";

/** Tiles same-sized images into one sheet, matching the reference sheets. */
export function tileImages(pattern: string, columns: number, rows: number, cellWidth: number, output: string): void {
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-framerate", "1", "-i", pattern,
    "-vf", `scale=${cellWidth}:-1,tile=${columns}x${rows}:padding=6:color=gray`,
    "-frames:v", "1", "-q:v", "3", output,
  ]);
}
