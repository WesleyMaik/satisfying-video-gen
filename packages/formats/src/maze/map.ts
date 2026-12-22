import type { Rng } from "@sve/core";

/** Tile grid of one course. `S` is where racers start, `K` where the knife waits. */
export interface Course {
  columns: number;
  rows: number;
  wall: boolean[];
  start: number;
  knife: number;
  /** Walking distance from the start, in tiles; -1 for walls. */
  distance: number[];
  farthest: number;
}

const ROOMS = [
  "####################",
  "#..................#",
  "#..................#",
  "#..................#",
  "#...############...#",
  "#...#.....#....#...#",
  "#...#.....#....#...#",
  "#...#..........#...#",
  "#...#..........#...#",
  "#...#..........#...#",
  "#...#.....#........#",
  "#...#.K...#........#",
  "#...#.....#........#",
  "#...################",
  "#...#..............#",
  "#...#..............#",
  "#...#..............#",
  "#...#..............#",
  "#..................#",
  "#..................#",
  "#..................#",
  "####...............#",
  "####............S..#",
  "####...............#",
  "####...............#",
  "####################",
];

const SWITCHBACK = [
  "####################",
  "#..................#",
  "#..K...............#",
  "#..................#",
  "#..................#",
  "###############....#",
  "#..................#",
  "#..................#",
  "#..................#",
  "#....###############",
  "#..................#",
  "#..................#",
  "#..................#",
  "###############....#",
  "#..................#",
  "#..................#",
  "#..................#",
  "#....###############",
  "#..................#",
  "#..................#",
  "#..................#",
  "#..................#",
  "#...............S..#",
  "#..................#",
  "#..................#",
  "####################",
];

const COURSES = { rooms: ROOMS, switchback: SWITCHBACK } as const;
export type CourseId = keyof typeof COURSES;

/** Loads a course, mirrored by the seed so two videos rarely share a layout. */
export function loadCourse(id: CourseId, rng: Rng): Course {
  const mirror = rng.chance(0.5);
  const flip = rng.chance(0.35);
  let lines: string[] = [...COURSES[id]];
  if (mirror) lines = lines.map((line) => [...line].reverse().join(""));
  if (flip) lines.reverse();
  const columns = lines[0]?.length ?? 0;
  const tiles = lines.join("");
  const wall = [...tiles].map((tile) => tile === "#");
  const start = tiles.indexOf("S");
  const distance = wall.map(() => -1);
  distance[start] = 0;
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const tile = queue[head] ?? 0;
    for (const next of [tile - 1, tile + 1, tile - columns, tile + columns]) {
      if (wall[next] !== false || distance[next] !== -1) continue;
      distance[next] = (distance[tile] ?? 0) + 1;
      queue.push(next);
    }
  }
  return { columns, rows: lines.length, wall, start, knife: tiles.indexOf("K"), distance, farthest: Math.max(...distance) };
}
