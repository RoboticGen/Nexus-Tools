// Snapping: a dragged wall or tape piece jumps so that one of its sockets sits on a free socket of
// the same kind, facing it. Pieces then join end to end in any shape without gaps.

import { getDef, type Kind } from "./catalog";
import { snapTo, toWorld, wrap, type Pose } from "./geom";

import type { Item } from "./store";

export const SNAP_RADIUS = 0.06; // metres: about half a car length
export const GRID = { piece: 0.05, object: 0.01 };
const SAME = 0.003; // sockets closer than this are joined

export interface WorldSocket {
  x: number;
  y: number;
  a: number;
  itemId: string;
  kind: Kind;
}

export function itemSockets(item: Item): WorldSocket[] {
  const def = getDef(item.def);
  if (!def) return [];
  return def.sockets.map((s) => {
    const [x, y] = toWorld(item, [s.x, s.y]);
    return { x, y, a: wrap(item.rot + s.a), itemId: item.id, kind: def.kind };
  });
}

/** Sockets of `kind` that nothing is joined to yet, ignoring the item being moved. */
export function freeSockets(items: Item[], kind: Kind, exceptId: string | null = null): WorldSocket[] {
  const all = items.filter((it) => it.id !== exceptId).flatMap(itemSockets);
  return all.filter(
    (s) => s.kind === kind && !all.some((o) => o !== s && o.kind === kind && Math.hypot(o.x - s.x, o.y - s.y) < SAME),
  );
}

export interface Placement extends Pose {
  /** The socket it joined, if it snapped. */
  target: WorldSocket | null;
}

/**
 * Where a piece lands when dropped at `pose`: on the nearest free socket within reach, turned to face
 * it, or else on the grid at its own angle.
 */
export function place(defId: string, pose: Pose, items: Item[], exceptId: string | null = null): Placement {
  const def = getDef(defId);
  if (!def) return { ...pose, target: null };
  let best: Placement | null = null;
  let bestD = SNAP_RADIUS;
  if (def.sockets.length) {
    const targets = freeSockets(items, def.kind, exceptId);
    for (const s of def.sockets) {
      const [sx, sy] = toWorld(pose, [s.x, s.y]);
      for (const t of targets) {
        const d = Math.hypot(t.x - sx, t.y - sy);
        if (d >= bestD) continue;
        const rot = wrap(t.a + Math.PI - s.a);
        const [ox, oy] = toWorld({ x: 0, y: 0, rot }, [s.x, s.y]);
        best = { x: t.x - ox, y: t.y - oy, rot, target: t };
        bestD = d;
      }
    }
  }
  if (best) return best;
  const step = def.kind === "wall" || def.kind === "tape" ? GRID.piece : GRID.object;
  return { x: snapTo(pose.x, step), y: snapTo(pose.y, step), rot: pose.rot, target: null };
}

const TAP_REACH = 0.12;

/**
 * Where a tapped piece goes: joined to the free socket nearest the tap, if one is close, else on
 * the grid under the finger. Tapping can't aim a piece's end the way dragging does, so it picks it.
 */
export function placeAtTap(defId: string, point: [number, number], items: Item[]): Placement {
  const def = getDef(defId);
  const pose = { x: point[0], y: point[1], rot: 0 };
  if (!def?.sockets.length) return place(defId, pose, items);
  let best: WorldSocket | null = null;
  let bestD = TAP_REACH;
  for (const t of freeSockets(items, def.kind)) {
    const d = Math.hypot(t.x - point[0], t.y - point[1]);
    if (d < bestD) { best = t; bestD = d; }
  }
  if (!best) return place(defId, pose, items);
  const s = def.sockets[0];
  const rot = wrap(best.a + Math.PI - s.a);
  const [ox, oy] = toWorld({ x: 0, y: 0, rot }, [s.x, s.y]);
  return { x: best.x - ox, y: best.y - oy, rot, target: best };
}
