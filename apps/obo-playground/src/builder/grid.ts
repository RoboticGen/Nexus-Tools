// Placement on the floor. Wall and line blocks live on a 20 cm grid, Clash of Clans style: a block
// covers one grid edge, lies along x or y, and a row is drawn from a block's end one block at a time,
// so walls always meet at grid points with no gaps or overlaps. Objects and the robot go anywhere.

import { ARC_STEP, BLOCK, curveId, getDef, isBlock } from "./catalog";
import { snapTo, toWorld, wrap, type Pose } from "./geom";

import type { Item } from "./store";
import type { Point } from "../sim/track";

export const OBJECT_GRID = 0.01;
const ALONG_X = 0;
const ALONG_Y = Math.PI / 2;

/** Lying along y (π/2 or -π/2), not along x. */
export const isUpright = (rot: number) => Math.abs(Math.cos(rot)) < 0.5;

const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0; // + 0 turns -0 into 0
const blockPose = (x: number, y: number, upright: boolean): Pose => ({ x: round(x), y: round(y), rot: upright ? ALONG_Y : ALONG_X });

// The nearest grid edge of one direction: an along-x block is centred half a step along x from a
// grid point, an along-y block half a step along y.
function edgeNear(x: number, y: number, upright: boolean): Pose {
  return upright
    ? blockPose(snapTo(x, BLOCK), snapTo(y - BLOCK / 2, BLOCK) + BLOCK / 2, true)
    : blockPose(snapTo(x - BLOCK / 2, BLOCK) + BLOCK / 2, snapTo(y, BLOCK), false);
}

/**
 * The grid edge for a block near (x, y). With `upright` given, it keeps that direction (moving or
 * turning a block); without, it takes whichever edge is nearer (a new block from the palette).
 */
export function snapBlock(x: number, y: number, upright?: boolean): Pose {
  if (upright !== undefined) return edgeNear(x, y, upright);
  const a = edgeNear(x, y, false);
  const b = edgeNear(x, y, true);
  return Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b;
}

/** Where a piece lands when dropped at `pose`: blocks on the grid, everything else on a 1 cm grid. */
export function place(defId: string, pose: Pose, moving: boolean): Pose {
  const def = getDef(defId);
  if (def?.curved) {
    if (moving) return { x: snapTo(pose.x, OBJECT_GRID), y: snapTo(pose.y, OBJECT_GRID), rot: pose.rot };
    const [sx, sy] = def.paths[0][0];
    return { x: snapTo(pose.x + sx, BLOCK) - sx, y: snapTo(pose.y + sy, BLOCK) - sy, rot: 0 };
  }
  if (isBlock(def)) {
    if (!moving) return snapBlock(pose.x, pose.y);
    const at = snapBlock(pose.x, pose.y, isUpright(pose.rot));
    // Keep the same pivot end after moving a rotated block.
    return { ...at, rot: Math.cos(pose.rot - at.rot) < 0 ? wrap(at.rot + Math.PI) : at.rot };
  }
  return { x: snapTo(pose.x, OBJECT_GRID), y: snapTo(pose.y, OBJECT_GRID), rot: wrap(pose.rot) };
}

/** A block's two ends: the grid points it joins. */
export function blockEnds(it: Pose & { def?: string }): [Point, Point] {
  const path = it.def && getDef(it.def)?.paths[0];
  const a = toWorld(it, path ? path[0] : [-BLOCK / 2, 0]);
  const b = toWorld(it, path ? path[path.length - 1] : [BLOCK / 2, 0]);
  const r = ([x, y]: Point): Point => [round(snapTo(x, BLOCK)), round(snapTo(y, BLOCK))];
  if (it.def && getDef(it.def)?.curved) return [[round(a[0]), round(a[1])], [round(b[0]), round(b[1])]];
  return [r(a), r(b)];
}

/** Turn about the first endpoint. Snapping the centre instead breaks ties differently on each turn. */
export function turnBlock(it: Item, delta: number): Pose {
  const [[x, y]] = blockEnds(it);
  const rot = wrap(it.rot + Math.sign(delta) * (getDef(it.def)?.curved ? ARC_STEP : ALONG_Y));
  const [dx, dy] = toWorld({ x: 0, y: 0, rot }, getDef(it.def)!.paths[0][0]);
  return { x: round(x - dx), y: round(y - dy), rot };
}

/** The end of a block within `reach` of a floor point, if any: where a row can be drawn from. */
export function endNear(it: Item, point: Point, reach: number): Point | null {
  if (!isBlock(getDef(it.def))) return null;
  let best: Point | null = null;
  let bestD = reach;
  for (const e of blockEnds(it)) {
    const d = Math.hypot(e[0] - point[0], e[1] - point[1]);
    if (d < bestD) [best, bestD] = [e, d];
  }
  return best;
}

/**
 * The row of blocks from grid point `from` toward a floor point: straight along x or y (whichever the
 * pointer has moved further in), one block per grid step, rounded to the nearest whole block.
 */
export function rowTo(from: Point, point: Point, max = 50): Pose[] {
  const dx = point[0] - from[0];
  const dy = point[1] - from[1];
  const upright = Math.abs(dy) > Math.abs(dx);
  const d = upright ? dy : dx;
  const n = Math.min(max, Math.round(Math.abs(d) / BLOCK));
  const step = Math.sign(d) * BLOCK;
  const out: Pose[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * step;
    out.push(upright ? blockPose(from[0], from[1] + t, true) : blockPose(from[0] + t, from[1], false));
  }
  return out;
}

/** The same block on the same grid edge (direction ignored: a turned-around block is the same one). */
export function sameBlock(a: Item, def: string, pose: Pose): boolean {
  return (
    a.def === def &&
    Math.abs(a.x - pose.x) < 1e-4 &&
    Math.abs(a.y - pose.y) < 1e-4 &&
    (getDef(def)?.curved ? Math.cos(a.rot - pose.rot) > 0.9999 : isUpright(a.rot) === isUpright(pose.rot))
  );
}

/** The blocks in line with `block`, from it to beside a floor point, up to the first gap. */
export function blocksToward(items: Item[], block: Item, point: Point): Item[] {
  const row = rowTo(blockEnds(block)[0], point).map((pose) => items.find((it) => sameBlock(it, block.def, pose)));
  const gap = row.findIndex((it) => !it || isUpright(it.rot) !== isUpright(block.rot));
  return (gap < 0 ? row : row.slice(0, gap)) as Item[];
}

/** Continue around the same circle from either end, up to the original piece. */
export function curveExtensions(item: Item, from: Point) {
  const first = blockEnds(item)[0];
  const sign = first[0] === from[0] && first[1] === from[1] ? -1 : 1;
  const source = getDef(item.def)!;
  const [sx, sy] = source.paths[0][0];
  const [cx, cy] = toWorld(item, [sx, sy + BLOCK]);
  const span = source.arcSteps!;
  return Array.from({ length: 48 - span }, (_, i) => {
    const steps = i + 1;
    const rot = wrap(item.rot + (sign > 0 ? span : -steps) * ARC_STEP);
    const def = curveId(source.kind, steps);
    const [ax, ay] = getDef(def)!.paths[0][0];
    const [x, y] = toWorld({ x: cx, y: cy, rot }, [-ax, -ay - BLOCK]);
    const pose = { x, y, rot };
    const end = blockEnds({ ...pose, def })[sign > 0 ? 1 : 0];
    return { pose, def, end };
  });
}

/** The four ways a row can leave a grid point. */
export const DIRECTIONS: readonly Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** The block one grid step from `from` in direction `dir`. */
export const stepBlock = (from: Point, dir: Point, i = 0): Pose =>
  blockPose(from[0] + dir[0] * (i + 0.5) * BLOCK, from[1] + dir[1] * (i + 0.5) * BLOCK, dir[1] !== 0);

/**
 * Where the selected block can grow, Clash of Clans style: from each end that no other block of the
 * same kind is joined to (a path only grows from its front), every direction that is still empty.
 * Each is shown as a faint block to tap or drag.
 */
export function growOptions(items: Item[], it: Item): { from: Point; dir: Point }[] {
  if (!isBlock(getDef(it.def))) return [];
  const joined = (p: Point) =>
    items.some((o) => o.id !== it.id && getDef(o.def)?.kind === getDef(it.def)?.kind && blockEnds(o).some((e) => Math.abs(e[0] - p[0]) < 1e-4 && Math.abs(e[1] - p[1]) < 1e-4));
  const out: { from: Point; dir: Point }[] = [];
  for (const from of blockEnds(it)) {
    if (joined(from)) continue;
    if (getDef(it.def)?.curved) {
      const { end } = curveExtensions(it, from)[0];
      out.push({ from, dir: [(end[0] - from[0]) / BLOCK, (end[1] - from[1]) / BLOCK] });
      continue;
    }
    for (const dir of DIRECTIONS) {
      const next = stepBlock(from, dir);
      if (!items.some((other) => sameBlock(other, it.def, next))) out.push({ from, dir });
    }
  }
  return out;
}

/**
 * A row along one direction, as far as the pointer has gone that way: at least one block (the
 * faint one that was grabbed), rounded to whole blocks.
 */
export function rowAlong(from: Point, dir: Point, point: Point, max = 50): Pose[] {
  const along = (point[0] - from[0]) * dir[0] + (point[1] - from[1]) * dir[1];
  const n = Math.max(1, Math.min(max, Math.round(along / BLOCK)));
  return Array.from({ length: n }, (_, i) => stepBlock(from, dir, i));
}
