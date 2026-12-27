// Can the world be played? It needs the robot, and the robot must not start inside a wall or an
// object, nor outside the walls when the walls close an area (a fenced track or a room).

import { getDef } from "./catalog";
import { rectsOverlap, toWorld, type Rect } from "./geom";
import { WALL_T } from "../sim/mujoco-world";
import { distToSegment, type Wall } from "../sim/track";

import type { Item } from "./store";

export interface Check {
  ok: boolean;
  robot: Item | null;
  /** A short message a child can act on, or null when the world is ready to play. */
  problem: string | null;
}

const CELL = 0.02;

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

/**
 * Areas the walls close off, on a 2 cm grid: `inside(x, y)` is true in a closed area. `any` says
 * whether the walls close any area at all.
 */
export function enclosure(walls: Wall[]): { any: boolean; inside: (x: number, y: number) => boolean } {
  if (!walls.length) return { any: false, inside: () => false };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const w of walls) {
    x0 = Math.min(x0, w.x1, w.x2);
    x1 = Math.max(x1, w.x1, w.x2);
    y0 = Math.min(y0, w.y1, w.y2);
    y1 = Math.max(y1, w.y1, w.y2);
  }
  x0 -= 3 * CELL;
  y0 -= 3 * CELL;
  const cols = Math.ceil((x1 + 3 * CELL - x0) / CELL);
  const rows = Math.ceil((y1 + 3 * CELL - y0) / CELL);
  const blocked = new Uint8Array(cols * rows);
  const reach = WALL_T + CELL * 0.75; // thick enough that a diagonal wall has no gaps between cells
  for (const w of walls) {
    const c0 = Math.max(0, Math.floor((Math.min(w.x1, w.x2) - reach - x0) / CELL));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(w.x1, w.x2) + reach - x0) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(w.y1, w.y2) - reach - y0) / CELL));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(w.y1, w.y2) + reach - y0) / CELL));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++)
        if (distToSegment(w, x0 + (c + 0.5) * CELL, y0 + (r + 0.5) * CELL) <= reach) blocked[r * cols + c] = 1;
  }
  // flood the outside in from the border
  const outside = new Uint8Array(cols * rows);
  const stack: number[] = [];
  const push = (c: number, r: number) => {
    const i = r * cols + c;
    if (c < 0 || r < 0 || c >= cols || r >= rows || blocked[i] || outside[i]) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let c = 0; c < cols; c++) { push(c, 0); push(c, rows - 1); }
  for (let r = 0; r < rows; r++) { push(0, r); push(cols - 1, r); }
  while (stack.length) {
    const i = stack.pop()!;
    const c = i % cols;
    const r = (i - c) / cols;
    push(c + 1, r); push(c - 1, r); push(c, r + 1); push(c, r - 1);
  }
  let any = false;
  for (let i = 0; i < blocked.length && !any; i++) any = !blocked[i] && !outside[i];
  return {
    any,
    inside: (x, y) => {
      const c = Math.floor((x - x0) / CELL);
      const r = Math.floor((y - y0) / CELL);
      if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
      return !outside[r * cols + c];
    },
  };
}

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
  const area = enclosure(walls);
  if (area.any && !area.inside(body.x, body.y)) {
    return { ok: false, robot, problem: "The car is outside your walls. Put it inside the track." };
  }
  return { ok: true, robot, problem: null };
}
