import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getDef, STATIC_PIECES } from "./catalog";
import { compileWorld } from "./compile";
import { toWorld } from "./geom";
import { freeSockets, place } from "./sockets";
import { builder, redo, undo, type Item } from "./store";
import { checkWorld, enclosure, wallSegments } from "./validate";
import { MujocoWorld } from "../sim/mujoco-world";
import { PlaygroundSim } from "../sim/playground-sim";

let n = 0;
const item = (def: string, x = 0, y = 0, rot = 0): Item => ({ id: `t${++n}`, def, x, y, rot });

// Builds a chain by dropping each piece next to the last free socket, the way a child drags them.
function chain(defs: string[], first: Item): Item[] {
  const items = [first];
  for (const def of defs) {
    const free = freeSockets(items, getDef(def)!.kind);
    const t = free[free.length - 1];
    // roughly where a child would drop it: its first socket near the free end, 2 cm off and turned a bit
    const s = getDef(def)!.sockets[0];
    const rot = t.a + Math.PI - s.a + 0.2;
    const [ox, oy] = toWorld({ x: 0, y: 0, rot }, [s.x, s.y]);
    const p = place(def, { x: t.x - ox + 0.015, y: t.y - oy - 0.015, rot }, items);
    expect(p.target).not.toBeNull();
    items.push(item(def, p.x, p.y, p.rot));
  }
  return items;
}

// A closed rectangle of walls, 1 m by 0.6 m, built from corners and straights.
function room(): Item[] {
  const pieces = ["wall-50", "wall-30", "wall-corner", "wall-20", "wall-20", "wall-corner", "wall-50", "wall-30", "wall-corner", "wall-20", "wall-20", "wall-corner"];
  return chain(pieces.slice(1), item(pieces[0]));
}

describe("catalog", () => {
  it("centres every piece and keeps sockets on its paths", () => {
    for (const def of STATIC_PIECES) {
      const pts = def.paths.flat();
      for (const s of def.sockets) expect(pts.some(([x, y]) => Math.hypot(x - s.x, y - s.y) < 1e-6)).toBe(true);
      expect(def.footprint.hx).toBeGreaterThan(0);
      expect(def.footprint.hy).toBeGreaterThan(0);
    }
  });
});

describe("snapping", () => {
  it("joins a straight wall to the end of another", () => {
    const a = item("wall-20");
    const p = place("wall-20", { x: 0.23, y: 0.02, rot: 0.4 }, [a]);
    expect(p.target).not.toBeNull();
    expect(p.x).toBeCloseTo(0.2, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(Math.abs(Math.sin(p.rot))).toBeLessThan(1e-6);
  });

  it("falls back to the grid out of reach, and never snaps walls to lines", () => {
    expect(place("wall-20", { x: 0.52, y: 0.31, rot: 0 }, [item("wall-20")])).toMatchObject({ x: 0.5, y: 0.3, target: null });
    expect(place("tape-20", { x: 0.21, y: 0, rot: 0 }, [item("wall-20")]).target).toBeNull();
  });

  it("closes a circle from four wide curves", () => {
    const items = chain(["wall-curve90", "wall-curve90", "wall-curve90"], item("wall-curve90"));
    // the last end lands on the first one, so no socket is left free
    expect(freeSockets(items, "wall")).toHaveLength(0);
  });
});

describe("checks", () => {
  it("finds the area a ring of walls closes", () => {
    const walls = wallSegments(room());
    const area = enclosure(walls);
    expect(area.any).toBe(true);
    const inside = room()[0];
    // the first wall runs along the bottom edge; the room lies to its left
    const [cx, cy] = toWorld(inside, [0.25, 0.3]);
    expect(area.inside(cx, cy)).toBe(true);
    expect(area.inside(cx, cy + 2)).toBe(false);
  });

  it("asks for the robot, then blocks a robot in a wall, outside the walls or in an object", () => {
    const walls = room();
    expect(checkWorld(walls).problem).toMatch(/Drag the OBO Car/);
    const [cx, cy] = toWorld(walls[0], [0.25, 0.3]);
    expect(checkWorld([...walls, item("obo-car", cx, cy)]).ok).toBe(true);
    expect(checkWorld([...walls, item("obo-car", walls[0].x, walls[0].y)]).problem).toMatch(/touching a wall/);
    expect(checkWorld([...walls, item("obo-car", cx, cy + 2)]).problem).toMatch(/outside your walls/);
    expect(checkWorld([...walls, item("obo-car", cx, cy), item("box", cx + 0.03, cy)]).problem).toMatch(/inside an object/);
  });

  it("lets the robot go anywhere when no walls close an area", () => {
    expect(checkWorld([item("wall-50"), item("obo-car", 0, 1)]).ok).toBe(true);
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
    const id = s.add("wall-20", { x: 0, y: 0, rot: 0 });
    builder.getState().select(null);
    builder.getState().select(id);
    expect(builder.temporal.getState().pastStates).toHaveLength(1);
    undo();
    expect(builder.getState().items).toHaveLength(0);
    redo();
    expect(builder.getState().items).toHaveLength(1);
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
      item("wall-20"),
      item("tape-curve90"),
      item("box", 1, 0, Math.PI / 4),
      item("obo-car", -0.5, 0.2, 1),
    ]);
    expect(t.name).toBe("My world");
    expect(t.walls).toHaveLength(1);
    expect(t.tape?.segments.length).toBeGreaterThan(4);
    expect(t.furniture?.[0]).toMatchObject({ x: 1, y: 0, rot: Math.PI / 4, look: { def: "box" } });
    expect(t.start).toEqual({ x: -0.5, y: 0.2, heading: 1 });
    expect(t.freeDrive).toBe(true);
  });

  it("drives in MuJoCo: the sonar sees a turned box, the line sensors see the tape", async () => {
    const t = compileWorld("test", [item("obo-car", 0, 0, 0), item("box", 0.5, 0, Math.PI / 4), item("tape-30", 0.15, 0)]);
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
    const drag = { id: null, def: "wall-20", x: 0, y: 0, rot: 0, visible: true, target: null };
    const a = builder.getState().add("wall-20", drag);
    const b = builder.getState().add("wall-20", { ...drag, x: 0.2 });
    expect(a).not.toBe(b);
    expect(builder.getState().items.map((it) => it.id)).toEqual([a, b]);
    builder.getState().clear();
  });
});
