// Everything the builder palette offers: wall and tape pieces that snap end to end, objects to
// bump into, and the robot. Each piece is described in its own frame (metres, x forward, y left,
// origin at the piece's centre), so the scene, the physics compiler and the checks share one source.

import { WALL_H, WALL_T } from "../sim/mujoco-world";

import type { Point } from "../sim/track";

export type Category = "walls" | "tape" | "furniture" | "racing" | "robots" | "uploads";
export type Kind = "wall" | "tape" | "object" | "robot";

/** Where another piece can join: a point on the piece's edge and the direction it faces outward. */
export interface Socket {
  x: number;
  y: number;
  a: number;
}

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
  paths: Point[][];
  sockets: Socket[];
  parts: Part[];
  footprint: Footprint;
  /** Uploaded models: the key of the stored .glb and the scale it is drawn at. */
  model?: { key: string; scale: number; offset: [number, number, number] };
}

export const TAPE_W = 0.019; // the same black tape as the line presets
export const CATEGORIES: { id: Category; name: string }[] = [
  { id: "walls", name: "Walls" },
  { id: "tape", name: "Lines" },
  { id: "furniture", name: "Furniture" },
  { id: "racing", name: "Racing" },
  { id: "robots", name: "Robots" },
  { id: "uploads", name: "My models" },
];

const QUARTER = Math.PI / 2;

// Moves paths and sockets so the piece's bounding box is centred on its origin: it then turns
// about its middle when rotated.
function centred(paths: Point[][], sockets: Socket[]) {
  const pts = paths.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  return {
    paths: paths.map((path) => path.map(([x, y]): Point => [round(x - cx), round(y - cy)])),
    sockets: sockets.map((s) => ({ x: round(s.x - cx), y: round(s.y - cy), a: s.a })),
  };
}

function pathFootprint(paths: Point[][], half: number, h: number): Footprint {
  const pts = paths.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2 + half, hy: (y1 - y0) / 2 + half, h };
}

type Shape = { paths: Point[][]; sockets: Socket[] };

const straight = (len: number): Shape => ({
  paths: [[[-len / 2, 0], [len / 2, 0]]],
  sockets: [{ x: -len / 2, y: 0, a: Math.PI }, { x: len / 2, y: 0, a: 0 }],
});

// A left-hand bend of radius r through `deg` degrees; joined the other way round it turns right.
function curve(r: number, deg: number): Shape {
  const phi = (deg * Math.PI) / 180;
  const n = Math.max(4, Math.round(deg / 11.25));
  const path: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (phi * i) / n;
    path.push([r * Math.sin(t), r * (1 - Math.cos(t))]);
  }
  const end = path[n];
  return { paths: [path], sockets: [{ x: 0, y: 0, a: Math.PI }, { x: end[0], y: end[1], a: phi }] };
}

const arm = 0.1;
const corner: Shape = {
  paths: [[[-arm, 0], [0, 0], [0, arm]]],
  sockets: [{ x: -arm, y: 0, a: Math.PI }, { x: 0, y: arm, a: QUARTER }],
};
const tee: Shape = {
  paths: [[[-arm, 0], [arm, 0]], [[0, 0], [0, arm]]],
  sockets: [{ x: -arm, y: 0, a: Math.PI }, { x: arm, y: 0, a: 0 }, { x: 0, y: arm, a: QUARTER }],
};
const cross: Shape = {
  paths: [[[-arm, 0], [arm, 0]], [[0, -arm], [0, arm]]],
  sockets: [
    { x: -arm, y: 0, a: Math.PI },
    { x: arm, y: 0, a: 0 },
    { x: 0, y: arm, a: QUARTER },
    { x: 0, y: -arm, a: -QUARTER },
  ],
};

function piece(kind: "wall" | "tape", id: string, name: string, shape: Shape): PieceDef {
  const { paths, sockets } = centred(shape.paths, shape.sockets);
  return {
    id: `${kind}-${id}`,
    name,
    category: kind === "wall" ? "walls" : "tape",
    kind,
    paths,
    sockets,
    parts: [],
    footprint: kind === "wall" ? pathFootprint(paths, WALL_T, WALL_H) : pathFootprint(paths, TAPE_W / 2, 0.002),
  };
}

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
    sockets: [],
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
  piece("wall", "10", "Wall 10 cm", straight(0.1)),
  piece("wall", "20", "Wall 20 cm", straight(0.2)),
  piece("wall", "30", "Wall 30 cm", straight(0.3)),
  piece("wall", "50", "Wall 50 cm", straight(0.5)),
  piece("wall", "corner", "Corner", corner),
  piece("wall", "curve45", "Gentle curve", curve(0.3, 45)),
  piece("wall", "curve90s", "Tight curve", curve(0.15, 90)),
  piece("wall", "curve90", "Wide curve", curve(0.3, 90)),
  piece("wall", "t", "T wall", tee),
  piece("tape", "10", "Line 10 cm", straight(0.1)),
  piece("tape", "20", "Line 20 cm", straight(0.2)),
  piece("tape", "30", "Line 30 cm", straight(0.3)),
  piece("tape", "curve45", "Gentle bend", curve(0.3, 45)),
  piece("tape", "curve90s", "Tight bend", curve(0.15, 90)),
  piece("tape", "curve90", "Wide bend", curve(0.3, 90)),
  piece("tape", "t", "Line T", tee),
  piece("tape", "cross", "Crossing", cross),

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
    sockets: [],
    parts: [],
    // the chassis box and the wheels, from obo_car.xml; the origin is the axle midpoint
    footprint: { cx: 0.033, cy: 0, hx: 0.058, hy: 0.062, h: 0.05 },
  },
];

const BY_ID = new Map(PIECES.map((p) => [p.id, p]));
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
