// Can the world be played? It needs the robot, and the robot must not start inside a wall or an
// object. Anywhere else on the floor is fine, inside or outside the walls.

import { getDef } from "./catalog";
import { rectsOverlap, toWorld, type Rect } from "./geom";
import { WALL_T } from "../sim/mujoco-world";

import type { Item } from "./store";
import type { Wall } from "../sim/track";

export interface Check {
  ok: boolean;
  robot: Item | null;
  /** A short message a child can act on, or null when the world is ready to play. */
  problem: string | null;
}

export function footprintRect(it: Item): Rect | null {
  const def = getDef(it.def);
  if (!def) return null;
  const { cx, cy, hx, hy } = def.footprint;
  const [x, y] = toWorld(it, [cx, cy]);
  return { x, y, hx, hy, a: it.rot };
}

export function wallSegments(items: Item[]): Wall[] {
  const out: Wall[] = [];
  for (const it of items) {
    const def = getDef(it.def);
    if (def?.kind !== "wall") continue;
    for (const path of def.paths) {
      const pts = path.map((p) => toWorld(it, p));
      for (let i = 1; i < pts.length; i++) out.push({ x1: pts[i - 1][0], y1: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1] });
    }
  }
  return out;
}

const segmentRect = (w: Wall): Rect => ({
  x: (w.x1 + w.x2) / 2,
  y: (w.y1 + w.y2) / 2,
  hx: Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / 2 + WALL_T,
  hy: WALL_T,
  a: Math.atan2(w.y2 - w.y1, w.x2 - w.x1),
});

export function checkWorld(items: Item[]): Check {
  const robot = items.find((it) => getDef(it.def)?.kind === "robot") ?? null;
  if (!robot) return { ok: false, robot, problem: "Drag the OBO Car into your world to play." };
  const body = footprintRect(robot)!;
  const walls = wallSegments(items);
  if (walls.some((w) => rectsOverlap(body, segmentRect(w)))) {
    return { ok: false, robot, problem: "The car is touching a wall. Move it into open space." };
  }
  for (const it of items) {
    if (getDef(it.def)?.kind !== "object") continue;
    const r = footprintRect(it);
    if (r && rectsOverlap(body, r)) return { ok: false, robot, problem: "The car is inside an object. Move it into open space." };
  }
  return { ok: true, robot, problem: null };
}
