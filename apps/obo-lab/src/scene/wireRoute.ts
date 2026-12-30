// Where each jumper wire's cable goes: an arch from plug to plug that clears every part on the
// way and the cables already laid, without ever shooting up into the air.

import * as THREE from 'three';

import {PARTS, keepoutWorld, legPositions, type Part} from '../circuit/parts';
import {SOCKET_BY_ID} from '../circuit/sockets';

import type {Wire} from '../circuit/solve';

/** breadboard surface height (the same as partKit's SOCKET_Y, kept here so this stays pure) */
const SOCKET_Y = 10.1;
export const PLUG_H = 6.5;
export const RADIUS = 0.62;
const CLEAR = 2.5; // air between a cable and the part under it
const APART = 2 * RADIUS + 0.6; // closest two cables may come
const NEAR_PLUG = 5; // cables leaving neighbouring holes run side by side here; that's fine
export const MAX_RISE = 48; // the tallest an arch may stand above its plugs
const SAMPLES = 32;

export type Obstacle = {x0: number; x1: number; z0: number; z1: number; top: number};

/** parts a wire must clear: big bodies by their keepout, small parts by their legs */
export function obstacles(parts: Part[]): Obstacle[] {
  return parts.map((p) => {
    const k = keepoutWorld(p);
    if (k) return {...k, top: SOCKET_Y + k.top};
    const legs = legPositions(p.type, p.x, p.z, p.rot);
    const xs = legs.map((l) => l[0]);
    const zs = legs.map((l) => l[1]);
    return {x0: Math.min(...xs) - 2.6, x1: Math.max(...xs) + 2.6, z0: Math.min(...zs) - 2.6, z1: Math.max(...zs) + 2.6, top: SOCKET_Y + PARTS[p.type].height};
  });
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

/** the cable's shape for handle height `h`. A cubic with both handles straight above the plugs
 *  leaves each plug upright and peaks at 3/4 of the way to h; when that would be tall and narrow
 *  (a pointy top), it is drawn instead as two upright runs joined by a round half-loop, the way
 *  a real jumper bends */
function arch(a: THREE.Vector3, b: THREE.Vector3, h: number): THREE.Curve<THREE.Vector3> {
  const top = Math.max(a.y, b.y);
  const peak = top + 0.75 * (h - top);
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  if (peak - top <= 0.6 * span) return new THREE.CubicBezierCurve3(a, new THREE.Vector3(a.x, h, a.z), new THREE.Vector3(b.x, h, b.z), b);
  const r = Math.max(1.2, span / 2);
  const shoulder = peak - r;
  const mid = new THREE.Vector3((a.x + b.x) / 2, peak, (a.z + b.z) / 2);
  const along = span > 0 ? new THREE.Vector3((b.x - a.x) / span, 0, (b.z - a.z) / span) : new THREE.Vector3(1, 0, 0);
  const k = 0.5523 * r; // cubic handle length for a quarter circle
  const a1 = new THREE.Vector3(a.x, shoulder, a.z);
  const b1 = new THREE.Vector3(b.x, shoulder, b.z);
  const path = new THREE.CurvePath<THREE.Vector3>();
  if (shoulder > a.y) path.add(new THREE.LineCurve3(a, a1));
  path.add(new THREE.CubicBezierCurve3(a1, a1.clone().setY(shoulder + k), mid.clone().addScaledVector(along, -k), mid));
  path.add(new THREE.CubicBezierCurve3(mid, mid.clone().addScaledVector(along, k), b1.clone().setY(shoulder + k), b1));
  if (shoulder > b.y) path.add(new THREE.LineCurve3(b1, b));
  return path;
}

const inside = (o: Obstacle, x: number, z: number, m: number) => x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m;

/** an arch between two plugs (`a`, `b` are the plug tops). The whole cable is checked, not just
 *  its peak: it rises until it clears the parts under it, then a little more if it would touch a
 *  cable already laid, but never past MAX_RISE */
export function wireCurve(a: THREE.Vector3, b: THREE.Vector3, seed = 0.5, obs: Obstacle[] = [], laid: THREE.Vector3[][] = []) {
  const top = Math.max(a.y, b.y);
  // a cubic with both handles at height h peaks at 3/4 of the way from the ends to h
  const handle = (rise: number) => top + rise / 0.75;
  const limit = handle(MAX_RISE);
  // parts the plugs stand next to can't be cleared at the plug itself: the cable rises out of it
  const over = obs.filter((o) => !inside(o, a.x, a.z, 0.5) && !inside(o, b.x, b.z, 0.5));
  const clearsParts = (pts: THREE.Vector3[]) => !pts.some((p, i) => i > 0 && i < SAMPLES && over.some((o) => inside(o, p.x, p.z, RADIUS) && p.y < o.top + CLEAR));
  const offPlug = (p: THREE.Vector3) => Math.hypot(p.x - a.x, p.z - a.z) > NEAR_PLUG && Math.hypot(p.x - b.x, p.z - b.z) > NEAR_PLUG;
  const near = laid.filter((pts) => pts.some((p) => Math.abs(p.x - (a.x + b.x) / 2) <= Math.abs(a.x - b.x) / 2 + 30 && Math.abs(p.z - (a.z + b.z) / 2) <= Math.abs(a.z - b.z) / 2 + 30));
  const touches = (pts: THREE.Vector3[]) => near.some((other) => pts.some((p) => offPlug(p) && other.some((q) => p.distanceToSquared(q) < APART * APART)));

  let h = handle(Math.min(28, 4 + a.distanceTo(b) * 0.2) + (seed - 0.5) * 4);
  while (h < limit && !clearsParts(arch(a, b, h).getPoints(SAMPLES))) h += 2;
  h = Math.min(h, limit);
  for (let k = 0; k < 6 && h + k * 2.5 <= limit; k++) {
    const c = arch(a, b, h + k * 2.5);
    if (!touches(c.getPoints(SAMPLES))) return c;
  }
  // can't avoid touching another cable without going sky-high: stay low and let them touch
  return arch(a, b, h);
}

/** every wire's cable, laid in order so each one arches over the cables before it */
export function layWires(parts: Part[], wires: Wire[]) {
  const obs = obstacles(parts);
  const laid: THREE.Vector3[][] = [];
  return wires.map((w) => {
    const a = SOCKET_BY_ID.get(w.a)!;
    const b = SOCKET_BY_ID.get(w.b)!;
    const c = wireCurve(new THREE.Vector3(a.x, a.y + PLUG_H, a.z), new THREE.Vector3(b.x, b.y + PLUG_H, b.z), hash(w.id), obs, laid);
    laid.push(c.getPoints(SAMPLES));
    return c;
  });
}
