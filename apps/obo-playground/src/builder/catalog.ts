// Everything the builder palette offers: one wall block and one line block that sit on a 20 cm grid
// (Clash of Clans style: every block the same size, rows drawn from a block's end), objects to bump
// into, and the robot. Each piece is described in its own frame (metres, x forward, y left,
// origin at the piece's centre), so the scene, the physics compiler and the checks share one source.

import { WALL_H, WALL_T } from "../sim/mujoco-world";

import type { Point } from "../sim/track";

export type Category = "blocks" | "furniture" | "racing" | "robots" | "uploads";
export type Kind = "wall" | "tape" | "object" | "robot";

/** A visual building block; `at` is the bottom centre (x, y, z), z up. */
export type Part =
  | { shape: "box"; at: [number, number, number]; size: [number, number, number]; color: string }
  | { shape: "cylinder"; at: [number, number, number]; r: number; rTop?: number; h: number; color: string };

/** The collider and selection box: centre offset, half sizes, height. */
export interface Footprint {
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  h: number;
}

export interface PieceDef {
  id: string;
  name: string;
  category: Category;
  kind: Kind;
  curved?: boolean;
  arcSteps?: number;
  paths: Point[][];
  parts: Part[];
  footprint: Footprint;
  /** Uploaded models: the key of the stored .glb and the scale it is drawn at. */
  model?: { key: string; scale: number; offset: [number, number, number] };
}

export const TAPE_W = 0.019; // the same black tape as the line presets
/** Every wall and line block is this long, and lies on a grid of this size. */
export const BLOCK = 0.2;
export const ARC_STEP = Math.PI / 24;
const STARTER_ARC_STEPS = 6; // 45 degrees in the palette; extensions still step by 7.5 degrees.
export const CATEGORIES: { id: Category; name: string }[] = [
  { id: "blocks", name: "Blocks" },
  { id: "furniture", name: "Furniture" },
  { id: "racing", name: "Racing" },
  { id: "robots", name: "Robots" },
  { id: "uploads", name: "My models" },
];

function pathFootprint(paths: Point[][], half: number, h: number): Footprint {
  const pts = paths.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2 + half, hy: (y1 - y0) / 2 + half, h };
}

// A block runs along its own x axis, one grid step long, centred on its origin.
function block(kind: "wall" | "tape", name: string, curved = false, arcSteps = 12): PieceDef {
  const half = BLOCK / 2;
  const arc = (): Point[] => Array.from({ length: arcSteps + 1 }, (_, i) => {
    const angle = i * ARC_STEP;
    const span = arcSteps * ARC_STEP;
    return [BLOCK * (Math.sin(angle) - Math.sin(span) / 2), BLOCK * ((1 + Math.cos(span)) / 2 - Math.cos(angle))];
  });
  const paths: Point[][] = curved ? [arc()] : [[[-half, 0], [half, 0]]];
  return {
    id: curved ? curveId(kind, arcSteps) : `${kind}-block`,
    curved,
    arcSteps: curved ? arcSteps : undefined,
    name,
    category: "blocks",
    kind,
    paths,
    parts: [],
    footprint: kind === "wall" ? pathFootprint(paths, WALL_T, WALL_H) : pathFootprint(paths, TAPE_W / 2, 0.002),
  };
}

/** Wall and line blocks: the pieces that live on the grid and are drawn in rows. */
export const isBlock = (def: PieceDef | undefined): def is PieceDef => def?.kind === "wall" || def?.kind === "tape";

// Objects are built from boxes and cylinders; the collider is their bounding box.
function object(category: "furniture" | "racing", id: string, name: string, parts: Part[]): PieceDef {
  let [x0, x1, y0, y1, h] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  for (const p of parts) {
    const [hx, hy, ph] = p.shape === "box" ? [p.size[0] / 2, p.size[1] / 2, p.size[2]] : [Math.max(p.r, p.rTop ?? 0), Math.max(p.r, p.rTop ?? 0), p.h];
    x0 = Math.min(x0, p.at[0] - hx);
    x1 = Math.max(x1, p.at[0] + hx);
    y0 = Math.min(y0, p.at[1] - hy);
    y1 = Math.max(y1, p.at[1] + hy);
    h = Math.max(h, p.at[2] + ph);
  }
  return {
    id,
    name,
    category,
    kind: "object",
    paths: [],
    parts,
    footprint: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, h },
  };
}

const box = (at: [number, number, number], size: [number, number, number], color: string): Part => ({ shape: "box", at, size, color });
const cyl = (at: [number, number, number], r: number, h: number, color: string, rTop?: number): Part => ({ shape: "cylinder", at, r, h, color, rTop });

// Sized for the 12 cm car, like the Living Room preset: a sofa is about five car lengths.
const SOFA = "#b5654a";
const WOOD = "#8a6a4f";
const TEAL = "#219cbc";
const GOLD = "#fdb713";
const ORANGE = "#f97316";
const WHITE = "#f8fafc";
const RED = "#dc2626";
const TYRE = "#27272a";
const LEAF = "#43b268";

const PIECES: PieceDef[] = [
  block("wall", "Wall"),
  block("tape", "Line"),
  block("wall", "Curved wall", true, STARTER_ARC_STEPS),
  block("tape", "Curved line", true, STARTER_ARC_STEPS),

  object("furniture", "sofa", "Sofa", [
    box([0, 0.02, 0], [0.6, 0.18, 0.06], SOFA),
    box([0, -0.08, 0], [0.6, 0.06, 0.13], SOFA),
    box([-0.27, 0.01, 0], [0.06, 0.2, 0.09], SOFA),
    box([0.27, 0.01, 0], [0.06, 0.2, 0.09], SOFA),
  ]),
  object("furniture", "armchair", "Armchair", [
    box([0, 0.02, 0], [0.26, 0.2, 0.06], TEAL),
    box([0, -0.09, 0], [0.26, 0.06, 0.12], TEAL),
    box([-0.11, 0.01, 0], [0.05, 0.22, 0.09], TEAL),
    box([0.11, 0.01, 0], [0.05, 0.22, 0.09], TEAL),
  ]),
  object("furniture", "table", "Coffee table", [
    box([0, 0, 0.055], [0.36, 0.2, 0.015], WOOD),
    box([-0.16, -0.08, 0], [0.02, 0.02, 0.055], WOOD),
    box([0.16, -0.08, 0], [0.02, 0.02, 0.055], WOOD),
    box([-0.16, 0.08, 0], [0.02, 0.02, 0.055], WOOD),
    box([0.16, 0.08, 0], [0.02, 0.02, 0.055], WOOD),
  ]),
  object("furniture", "bookshelf", "Bookshelf", [
    box([0, 0, 0], [0.4, 0.12, 0.3], WOOD),
    box([-0.1, 0.055, 0.03], [0.14, 0.02, 0.1], GOLD),
    box([0.08, 0.055, 0.16], [0.18, 0.02, 0.1], TEAL),
  ]),
  object("furniture", "footstool", "Footstool", [cyl([0, 0, 0], 0.1, 0.07, GOLD)]),
  object("furniture", "plant", "Plant", [cyl([0, 0, 0], 0.05, 0.08, SOFA, 0.06), cyl([0, 0, 0.08], 0.07, 0.12, LEAF, 0.01)]),
  object("furniture", "box", "Box", [box([0, 0, 0], [0.1, 0.1, 0.1], WOOD)]),

  object("racing", "cone", "Cone", [box([0, 0, 0], [0.07, 0.07, 0.006], ORANGE), cyl([0, 0, 0.006], 0.03, 0.085, ORANGE, 0.004)]),
  object("racing", "barrier", "Barrier", [
    box([-0.1, 0, 0], [0.1, 0.05, 0.06], RED),
    box([0, 0, 0], [0.1, 0.05, 0.06], WHITE),
    box([0.1, 0, 0], [0.1, 0.05, 0.06], RED),
  ]),
  object("racing", "tyres", "Tyre stack", [cyl([0, 0, 0], 0.05, 0.03, TYRE), cyl([0, 0, 0.03], 0.05, 0.03, TYRE), cyl([0, 0, 0.06], 0.05, 0.03, TYRE)]),
  object("racing", "pillar", "Pillar", [cyl([0, 0, 0], 0.03, 0.15, TEAL)]),

  {
    id: "obo-car",
    name: "OBO Car",
    category: "robots",
    kind: "robot",
    paths: [],
    parts: [],
    // the chassis box and the wheels, from obo_car.xml; the origin is the axle midpoint
    footprint: { cx: 0.033, cy: 0, hx: 0.058, hy: 0.062, h: 0.05 },
  },
];

const BY_ID = new Map(PIECES.map((p) => [p.id, p]));
// Partial arcs use the same catalog lookup as palette pieces throughout Build and Play.
export function curveId(kind: Kind, steps: number) {
  return steps === 12 ? `${kind}-curve` : `${kind}-curve-${steps}`;
}
for (const kind of ["wall", "tape"] as const) {
  for (let steps = 1; steps < 48; steps++) {
    if (steps === STARTER_ARC_STEPS) continue;
    const def = block(kind, kind === "wall" ? "Curved wall" : "Curved line", true, steps);
    def.id = curveId(kind, steps);
    BY_ID.set(def.id, def);
  }
}
const uploads = new Map<string, PieceDef>();

export const ROBOT_ID = "obo-car";
export const STATIC_PIECES: readonly PieceDef[] = PIECES;

/** Uploaded models join the catalog while the page is open. */
export function registerUpload(def: PieceDef) {
  uploads.set(def.id, def);
}
export function unregisterUpload(id: string) {
  uploads.delete(id);
}
export function uploadDefs(): PieceDef[] {
  return [...uploads.values()];
}

export function getDef(id: string): PieceDef | undefined {
  return BY_ID.get(id) ?? uploads.get(id);
}
