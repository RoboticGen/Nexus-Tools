// Turns a built world into the same Track the presets use: wall pieces become walls, line pieces
// become open tape, objects become (rotated) furniture boxes and the robot sets the start. The
// physics, sensors and programs then treat it like any other world.

import { getDef, TAPE_W } from "./catalog";
import { toWorld } from "./geom";

import type { Item } from "./store";
import type { Furniture } from "../sim/room";
import type { Point, Track, Wall } from "../sim/track";

const MARGIN = 0.3;

export function compileWorld(name: string, items: Item[]): Track {
  const walls: Wall[] = [];
  const tape: Wall[] = [];
  const furniture: Furniture[] = [];
  const points: Point[] = [];
  let start: Track["start"] = { x: 0, y: 0, heading: 0 };

  for (const it of items) {
    const def = getDef(it.def);
    if (!def) continue;
    if (def.kind === "wall" || def.kind === "tape") {
      const out = def.kind === "wall" ? walls : tape;
      for (const path of def.paths) {
        const pts = path.map((p) => toWorld(it, p));
        points.push(...pts);
        for (let i = 1; i < pts.length; i++) out.push({ x1: pts[i - 1][0], y1: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1] });
      }
    } else if (def.kind === "object") {
      const { cx, cy, hx, hy, h } = def.footprint;
      const [x, y] = toWorld(it, [cx, cy]);
      furniture.push({ x, y, hx, hy, h, rot: it.rot, look: { def: it.def, x: it.x, y: it.y, rot: it.rot } });
      points.push([x - hx - hy, y - hx - hy], [x + hx + hy, y + hx + hy]);
    } else {
      start = { x: it.x, y: it.y, heading: it.rot };
      points.push([it.x, it.y]);
    }
  }

  let ext = 0.5;
  for (const [x, y] of points) ext = Math.max(ext, Math.abs(x), Math.abs(y));
  return {
    name: name.trim() || "My world",
    walls,
    start,
    extent: ext + MARGIN,
    width: 0.5,
    centerline: [],
    inner: [],
    outer: [],
    startLine: null,
    ...(tape.length ? { tape: { segments: tape, width: TAPE_W } } : {}),
    ...(furniture.length ? { furniture } : {}),
    freeDrive: true,
  };
}
