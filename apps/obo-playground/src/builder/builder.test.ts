import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BLOCK, STATIC_PIECES } from "./catalog";
import { compileWorld } from "./compile";
import { blockEnds, blocksToward, curveExtensions, endNear, growOptions, isUpright, place, rowAlong, rowTo, snapBlock } from "./grid";
import { builder, redo, undo, type Item } from "./store";
import { checkWorld } from "./validate";
import { MujocoWorld } from "../sim/mujoco-world";
import { PlaygroundSim } from "../sim/playground-sim";
import { trackFromPreset } from "../sim/track";

import type { Point } from "../sim/track";

let n = 0;
const item = (def: string, x = 0, y = 0, rot = 0): Item => ({ id: `t${++n}`, def, x, y, rot });

// Draws rows of blocks corner to corner, the way a child drags from a block's end.
function rows(def: string, corners: Point[]): Item[] {
  const out: Item[] = [];
  for (let i = 1; i < corners.length; i++) for (const p of rowTo(corners[i - 1], corners[i])) out.push(item(def, p.x, p.y, p.rot));
  return out;
}

// A closed rectangle of wall blocks, 1 m by 0.6 m, with its corner at the origin.
const room = () => rows("wall-block", [[0, 0], [1, 0], [1, 0.6], [0, 0.6], [0, 0]]);

describe("catalog", () => {
  it("offers straight and curved walls and lines", () => {
    const blocks = STATIC_PIECES.filter((d) => d.category === "blocks");
    expect(blocks.map((d) => d.id)).toEqual(["wall-block", "tape-block", "wall-curve-6", "tape-curve-6"]);
    for (const def of blocks.filter((d) => !d.curved)) {
      const [[a, b]] = def.paths;
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(BLOCK, 9);
    }
    for (const def of STATIC_PIECES) {
      expect(def.footprint.hx).toBeGreaterThan(0);
      expect(def.footprint.hy).toBeGreaterThan(0);
    }
  });
});

describe("grid", () => {
  it("extends curves in small increments up to a closed circle from either end", () => {
    for (const def of ["wall-curve", "tape-curve"]) {
      const start = item(def, 0.1, 0.1);
      for (const end of blockEnds(start)) {
        const options = curveExtensions(start, end);
        expect(options).toHaveLength(36);
        expect(Math.hypot(options[0].end[0] - end[0], options[0].end[1] - end[1])).toBeCloseTo(0.02616, 4);
        const last = options[35];
        const pieces = [start, item(last.def, last.pose.x, last.pose.y, last.pose.rot)];
        const ends = pieces.flatMap((piece) => blockEnds(piece).map(String));
        expect(new Set(ends).size).toBe(2);
        expect(ends.every((point) => ends.filter((other) => other === point).length === 2)).toBe(true);
        const track = compileWorld("Circle", pieces);
        expect((def === "wall-curve" ? track.walls : track.tape?.segments)?.length).toBe(48);
      }
    }
  });
  it("puts a block on the nearest grid edge, along x or y", () => {
    expect(snapBlock(0.12, 0.03)).toEqual({ x: 0.1, y: 0, rot: 0 });
    expect(snapBlock(0.02, 0.33)).toEqual({ x: 0, y: 0.3, rot: Math.PI / 2 });
    // moving keeps the direction
    expect(snapBlock(0.12, 0.03, true)).toEqual({ x: 0.2, y: 0.1, rot: Math.PI / 2 });
    expect(place("wall-block", { x: 0.12, y: 0.03, rot: 0.4 }, false)).toEqual({ x: 0.1, y: 0, rot: 0 });
  });

  it("leaves objects free, on a 1 cm grid at their own angle", () => {
    expect(place("box", { x: 0.123, y: 0.456, rot: 0.4 }, false)).toEqual({ x: 0.12, y: 0.46, rot: 0.4 });
  });

  it("finds a block's ends on grid points, and only near them", () => {
    const b = item("wall-block", 0, 0.3, Math.PI / 2);
    const [p, q] = blockEnds(b);
    expect([p, q].sort((u, v) => u[1] - v[1])).toEqual([[0, 0.2], [0, 0.4]]);
    expect(endNear(b, [0.01, 0.39], 0.05)).toEqual([0, 0.4]);
    expect(endNear(b, [0, 0.3], 0.05)).toBeNull();
    expect(endNear(item("box"), [0, 0], 1)).toBeNull();
  });

  it("draws a straight row from an end, a whole block at a time", () => {
    // mostly along x, a little off: three blocks along x
    const r = rowTo([0.2, 0], [0.78, 0.07]);
    expect(r.map((p) => [p.x, p.y])).toEqual([[0.3, 0], [0.5, 0], [0.7, 0]]);
    expect(r.every((p) => !isUpright(p.rot))).toBe(true);
    // backwards along y
    expect(rowTo([0, 0], [0.02, -0.41]).map((p) => [p.x, p.y, isUpright(p.rot)])).toEqual([
      [0, -0.1, true],
      [0, -0.3, true],
    ]);
    // under half a block: nothing yet
    expect(rowTo([0, 0], [0.09, 0])).toEqual([]);
  });

  it("finds the row of blocks up to beside the pointer, without its bends or what is past a gap", () => {
    const items = [...rows("wall-block", [[0, 0], [1, 0], [1, 0.6]]), item("wall-block", 1.3, 0), item("tape-block", 0.5, 0)];
    const xs = (from: Item, point: Point) => blocksToward(items, from, point).map((it) => it.x);
    expect(xs(items[1], [0.75, 0.2])).toEqual([0.3, 0.5, 0.7]);
    expect(xs(items[1], [0.05, -0.1])).toEqual([0.1]);
    expect(xs(items[1], [2, 0.3])).toEqual([0.3, 0.5, 0.7, 0.9]);
    expect(xs(items[1], [0.3, 0.9])).toEqual([]);
  });

  it("offers a faint block on every free side of a block's ends", () => {
    const a = item("wall-block", 0.1, 0);
    // alone: three ways on from each end (not back along itself)
    expect(growOptions([a], a)).toHaveLength(6);
    // joined at its right end: only the free left end offers anything; a line there doesn't count
    const b = item("wall-block", 0.3, 0);
    const opts = growOptions([a, b], a);
    expect(opts).toHaveLength(3);
    expect(opts.every((o) => o.from[0] === 0 && o.from[1] === 0)).toBe(true);
    expect(growOptions([a, item("tape-block", 0.3, 0)], a)).toHaveLength(6);
    // in the middle of a row: nothing to offer
    expect(growOptions([item("wall-block", -0.1, 0), a, b], a)).toEqual([]);
    expect(growOptions([item("box")], item("box"))).toEqual([]);
  });

  it("grows a grabbed faint block along its arrow only, at least one block", () => {
    const right = rowAlong([0.2, 0], [1, 0], [0.75, 0.3]);
    expect(right.map((p) => [p.x, p.y])).toEqual([[0.3, 0], [0.5, 0], [0.7, 0]]);
    // dragged back past its start: still the one grabbed block
    expect(rowAlong([0.2, 0], [1, 0], [-0.5, 0])).toEqual([{ x: 0.3, y: 0, rot: 0 }]);
    const down = rowAlong([0, 0], [0, -1], [0.1, -0.42]);
    expect(down.map((p) => [p.x, p.y, isUpright(p.rot)])).toEqual([[0, -0.1, true], [0, -0.3, true]]);
  });

  it("meets at every corner: the rows of a room share their end points", () => {
    const ends = room().flatMap((b) => blockEnds(b).map(([x, y]) => `${x},${y}`));
    const count = new Map<string, number>();
    for (const e of ends) count.set(e, (count.get(e) ?? 0) + 1);
    // a closed ring: every grid point is shared by exactly two blocks
    expect([...count.values()].every((c) => c === 2)).toBe(true);
    expect(count.size).toBe(16);
  });
});

describe("checks", () => {
  it("asks for the robot, then blocks a robot in a wall or in an object, but not outside the walls", () => {
    const walls = room();
    expect(checkWorld(walls).problem).toMatch(/Drag the OBO Car/);
    const [cx, cy] = [0.5, 0.3];
    expect(checkWorld([...walls, item("obo-car", cx, cy)]).ok).toBe(true);
    expect(checkWorld([...walls, item("obo-car", 0.5, 0)]).problem).toMatch(/touching a wall/);
    expect(checkWorld([...walls, item("obo-car", cx, cy + 2)]).ok).toBe(true);
    expect(checkWorld([...walls, item("obo-car", cx, cy), item("box", cx + 0.03, cy)]).problem).toMatch(/inside an object/);
  });
});

describe("store", () => {
  beforeEach(() => {
    builder.getState().clear();
    builder.temporal.getState().clear();
  });
  afterEach(() => builder.getState().clear());

  it("undoes and redoes placing, but not selecting", () => {
    const s = builder.getState();
    const id = s.add("wall-block", { x: 0.1, y: 0, rot: 0 });
    builder.getState().select([]);
    builder.getState().select([id]);
    expect(builder.temporal.getState().pastStates).toHaveLength(1);
    undo();
    expect(builder.getState().items).toHaveLength(0);
    redo();
    expect(builder.getState().items).toHaveLength(1);
  });

  it("adds a row in one undo step, and never doubles a block", () => {
    const s = builder.getState();
    s.add("wall-block", { x: 0.1, y: 0, rot: 0 });
    builder.getState().addRow("wall-block", rowTo([0, 0], [0.6, 0]));
    expect(builder.getState().items).toHaveLength(3);
    // the same block turned round, and a line on the same edge: the line is new, the wall isn't
    builder.getState().add("wall-block", { x: 0.3, y: 0, rot: Math.PI });
    builder.getState().add("tape-block", { x: 0.3, y: 0, rot: 0 });
    expect(builder.getState().items).toHaveLength(4);
    undo();
    undo();
    expect(builder.getState().items).toHaveLength(1);
  });

  it("turns a block a quarter and nudges it a whole block", () => {
    const s = builder.getState();
    s.add("wall-block", { x: 0.1, y: 0, rot: 0 });
    builder.getState().rotateSelected(Math.PI / 4);
    const turned = builder.getState().items[0];
    expect(isUpright(turned.rot)).toBe(true);
    expect(turned).toMatchObject({ x: 0, y: 0.1, rot: Math.PI / 2 });
    builder.getState().nudgeSelected(0.01, 0);
    expect(builder.getState().items[0].x).toBeCloseTo(turned.x + BLOCK, 9);
  });

  it("turns around a fixed endpoint without drifting, even after a move", () => {
    const s = builder.getState();
    const id = s.add("tape-block", { x: 0.1, y: 0, rot: 0 });
    const current = () => builder.getState().items[0];
    s.rotateSelected(-Math.PI / 4);
    expect(current()).toMatchObject({ x: 0, y: -0.1 });
    s.update(id, place("tape-block", { ...current(), x: 0.4 }, true));
    s.rotateSelected(Math.PI / 4);
    expect(current()).toMatchObject({ x: 0.5, y: 0 });
    for (let i = 0; i < 4; i++) s.rotateSelected(Math.PI / 4);
    expect(blockEnds(current())).toEqual([[0.4, 0], [0.6, 0]]);
  });

  it("rejects moves, nudges and turns onto occupied edges without adding undo steps", () => {
    const s = builder.getState();
    s.add("wall-block", { x: 0.3, y: 0, rot: 0 });
    s.add("wall-block", { x: 0, y: 0.1, rot: Math.PI / 2 });
    const id = s.add("wall-block", { x: 0.1, y: 0, rot: 0 });
    const before = builder.getState().items;
    s.update(id, { x: 0.3, y: 0, rot: Math.PI });
    s.nudgeSelected(0.01, 0);
    s.rotateSelected(Math.PI / 4);
    expect(builder.getState().items).toBe(before);
    expect(builder.temporal.getState().pastStates).toHaveLength(3);
  });

  it("moves and deletes several pieces together, each in one undo step", () => {
    const s = builder.getState();
    const ids = [0.1, 0.3].map((x) => s.add("wall-block", { x, y: 0, rot: 0 }));
    ids.push(s.add("box", { x: 0.05, y: 0.5, rot: 0 }));
    s.add("wall-block", { x: 0.7, y: 0, rot: 0 });
    const xs = () => builder.getState().items.map((it) => Number(it.x.toFixed(3)));
    s.select(ids);
    s.nudgeSelected(0.01, 0); // a whole grid step, onto each other's old places
    expect(xs()).toEqual([0.3, 0.5, 0.25, 0.7]);
    s.nudgeSelected(0.01, 0); // blocked by the wall that stays
    expect(xs()).toEqual([0.3, 0.5, 0.25, 0.7]);
    s.removeSelected();
    expect(xs()).toEqual([0.7]);
    undo();
    undo();
    expect(xs()).toEqual([0.1, 0.3, 0.05, 0.7]);
  });

  it("keeps one robot: placing another moves it", () => {
    const s = builder.getState();
    s.add("obo-car", { x: 0, y: 0, rot: 0 });
    builder.getState().add("obo-car", { x: 1, y: 0, rot: 0 });
    const robots = builder.getState().items.filter((it) => it.def === "obo-car");
    expect(robots).toHaveLength(1);
    expect(robots[0].x).toBe(1);
  });
});

describe("compiled world", () => {
  it("becomes walls, tape, rotated furniture and a start", () => {
    const t = compileWorld("  ", [
      item("wall-block", 0.1, 0),
      ...rows("tape-block", [[0, 0.4], [0.6, 0.4]]),
      item("box", 1, 0, Math.PI / 4),
      item("obo-car", -0.5, 0.2, 1),
    ]);
    expect(t.name).toBe("My world");
    expect(t.walls).toHaveLength(1);
    expect(t.tape?.segments).toHaveLength(3);
    expect(t.furniture?.[0]).toMatchObject({ x: 1, y: 0, rot: Math.PI / 4, look: { def: "box" } });
    expect(t.start).toEqual({ x: -0.5, y: 0.2, heading: 1 });
    expect(t.freeDrive).toBe(true);
  });

  // The preset writes each collider out by hand; it must be what the builder gives the same piece.
  it("gives the Living Room preset's furniture the colliders of the builder's pieces", () => {
    const furniture = trackFromPreset("room").furniture!;
    expect(furniture.map((f) => f.look.def)).toEqual(["sofa", "bookshelf", "armchair", "footstool", "plant"]);
    for (const f of furniture) {
      const [built] = compileWorld("", [item(f.look.def, f.look.x, f.look.y, f.look.rot)]).furniture!;
      for (const key of ["x", "y", "hx", "hy", "h", "rot"] as const) expect(f[key]).toBeCloseTo(built[key]!, 9);
    }
  });

  it("drives in MuJoCo: the sonar sees a turned box, the line sensors see the tape", async () => {
    const t = compileWorld("test", [item("obo-car", 0, 0, 0), item("box", 0.5, 0, Math.PI / 4), ...rows("tape-block", [[0, 0], [0.4, 0]])]);
    const world = new MujocoWorld(t);
    try {
      await world.init();
      world.step();
      // the box's corner points at the car: half its diagonal in front of its centre
      const corner = 0.5 - Math.SQRT2 * 0.05 - 0.08356;
      expect(world.getSensors().front).toBeCloseTo(corner, 1);
      expect(world.getLineSensors().some((v) => v === 1)).toBe(true);
    } finally {
      world.dispose();
    }
  });

  it("is free drive: no laps", async () => {
    const t = compileWorld("test", [item("obo-car")]);
    const sim = new PlaygroundSim(t);
    try {
      await sim.setTrack(t);
      expect(sim.getSnapshot().freeDrive).toBe(true);
    } finally {
      sim.dispose();
    }
  });
});

describe("store ids", () => {
  it("gives each placed piece its own id, even when added from a drag", () => {
    builder.getState().clear();
    const drag = { id: null, def: "wall-block", x: 0.1, y: 0, rot: 0, visible: true };
    const a = builder.getState().add("wall-block", drag);
    const b = builder.getState().add("wall-block", { ...drag, x: 0.3 });
    expect(a).not.toBe(b);
    expect(builder.getState().items.map((it) => it.id)).toEqual([a, b]);
    builder.getState().clear();
  });
});
