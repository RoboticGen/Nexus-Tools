// 2D helpers on the ground plane (metres, physics frame: x forward, y left, angles CCW).

import type { Point } from "../sim/track";

export interface Pose {
  x: number;
  y: number;
  rot: number;
}

export function toWorld(pose: Pose, [px, py]: Point): Point {
  const c = Math.cos(pose.rot);
  const s = Math.sin(pose.rot);
  return [pose.x + c * px - s * py, pose.y + s * px + c * py];
}

/** Wraps an angle into (-π, π]. */
export function wrap(a: number): number {
  const t = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.abs(t + Math.PI) < 1e-9 ? Math.PI : t;
}

export const snapTo = (v: number, step: number) => Math.round(Math.round(v / step) * step * 1e6) / 1e6;

/** An oriented rectangle: centre, half sizes and angle. */
export interface Rect {
  x: number;
  y: number;
  hx: number;
  hy: number;
  a: number;
}

// Separating axis test for two oriented rectangles; touching edges count as clear.
export function rectsOverlap(p: Rect, q: Rect, slack = 1e-4): boolean {
  const axes = [p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2];
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  for (const a of axes) {
    const ax = Math.cos(a);
    const ay = Math.sin(a);
    const radius = (r: Rect) =>
      r.hx * Math.abs(Math.cos(r.a) * ax + Math.sin(r.a) * ay) + r.hy * Math.abs(-Math.sin(r.a) * ax + Math.cos(r.a) * ay);
    if (Math.abs(dx * ax + dy * ay) >= radius(p) + radius(q) - slack) return false;
  }
  return true;
}
