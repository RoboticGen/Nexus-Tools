// Dragging pieces: from the palette into the world, or around the world, and drawing a row of
// blocks from a block's end. Listeners sit on the window, so a drag that starts on a palette tile
// keeps working over the 3D view, with mouse or touch.

import { getDef } from "@/builder/catalog";
import { blockEnds, curveExtensions, place, rowAlong, rowTo, stepBlock } from "@/builder/grid";
import { builder, type Item } from "@/builder/store";

import type { Pose } from "@/builder/geom";
import type { CameraControlsImpl } from "@react-three/drei";

/** Filled in by the builder scene while it is mounted. */
export const sceneApi: {
  floorAt: ((clientX: number, clientY: number) => [number, number] | null) | null;
  controls: CameraControlsImpl | null;
  frame: (() => void) | null;
  top: (() => void) | null;
} = { floorAt: null, controls: null, frame: null, top: null };

const START_PX = 6; // a press that moves less than this is a tap, not a drag

/** The press a drag starts from. */
interface Press {
  clientX: number;
  clientY: number;
  pointerId: number;
}

export interface DragStart extends Press {
  def: string;
  /** The item being moved, or null for a new piece from the palette. */
  id: string | null;
  rot: number;
  /** From the pointer's floor point to the piece's origin, so it doesn't jump under the finger. */
  offset: [number, number];
}

let active: (() => void) | null = null;

function setOrbit(enabled: boolean) {
  const c = sceneApi.controls;
  if (!c) return;
  c.enabled = enabled;
  // disabling clears touch-action; keep the canvas from scrolling the page mid-drag
  (c as unknown as { _domElement?: HTMLElement })._domElement?.style.setProperty("touch-action", "none");
}

/** Follows the pointer from a press until it lets go. A press that barely moves is a tap: `onEnd` gets moved = false. */
function track(press: Press, onMove: (e: PointerEvent) => void, onEnd: (commit: boolean, moved: boolean) => void) {
  const listeners = new AbortController();
  let moved = false;
  const end = (commit: boolean) => {
    listeners.abort();
    active = null;
    setOrbit(true);
    onEnd(commit, moved);
  };
  const on = (type: "pointermove" | "pointerup" | "pointercancel", listener: (e: PointerEvent) => void) =>
    window.addEventListener(type, (e) => e.pointerId === press.pointerId && listener(e), { signal: listeners.signal });
  on("pointermove", (e) => {
    moved ||= Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) >= START_PX;
    if (moved) onMove(e);
  });
  on("pointerup", () => end(true));
  on("pointercancel", () => end(false));
  active = () => end(false);
}

export function startDrag(start: DragStart) {
  active?.();
  if (!getDef(start.def)) return;
  const fromPalette = start.id === null;
  // pressing a piece in the world must never orbit the camera, even before it moves
  if (!fromPalette) setOrbit(false);

  const onMove = (e: PointerEvent) => {
    setOrbit(false);
    const s = builder.getState();
    const p = sceneApi.floorAt?.(e.clientX, e.clientY) ?? null;
    const rot = s.drag?.rot ?? start.rot;
    if (!p) {
      s.setDrag({ id: start.id, def: start.def, x: 0, y: 0, rot, visible: false });
      return;
    }
    const at = place(start.def, { x: p[0] + start.offset[0], y: p[1] + start.offset[1], rot: start.rot }, !fromPalette);
    s.setDrag({ id: start.id, def: start.def, ...at, visible: true });
  };

  const finish = (commit: boolean, moved: boolean) => {
    const s = builder.getState();
    const d = s.drag;
    s.setDrag(null);
    if (commit && moved && d?.visible) {
      if (start.id) s.update(start.id, d);
      else s.add(start.def, d);
      s.setPlacing(null);
    } else if (commit && !moved && fromPalette) {
      // a tap on a tile: the next tap on the floor puts the piece there
      s.setPlacing(s.placing === start.def ? null : start.def);
    }
  };
  track(start, onMove, finish);
}

export interface RowStart extends Press {
  item: Item;
  /** The block kind to draw: the block whose end was pressed. */
  def: string;
  /** That end: a grid point. */
  from: [number, number];
  /** Set when a faint block was grabbed: the row only grows that way, and a tap adds that block. */
  dir?: [number, number];
}

/**
 * Draws a row from a block's end, Clash of Clans style: faint blocks follow the pointer in a straight
 * line, a whole block at a time, and are placed when it lets go. From a grabbed faint block the row
 * keeps that block's direction, and a tap adds just that block; from a bare end, a tap does nothing.
 */
export function startRowDrag(start: RowStart) {
  active?.();
  setOrbit(false); // the press is on a block: never orbit
  const { dir } = start;
  const def = getDef(start.def);
  const curves = def?.curved ? curveExtensions(start.item, start.from) : null;
  if (curves) {
    const ends = builder.getState().items
      .filter((it) => it.id !== start.item.id && getDef(it.def)?.kind === def?.kind)
      .flatMap(blockEnds);
    const join = curves.findIndex(({ end }) => ends.some(([x, y]) => Math.hypot(x - end[0], y - end[1]) < 0.0001));
    if (join >= 0) curves.length = join + 1;
  }
  if (dir) builder.getState().setRow({ def: curves?.[0].def ?? start.def, from: start.from, poses: [curves?.[0].pose ?? stepBlock(start.from, dir)] });

  const onMove = (e: PointerEvent) => {
    const p = sceneApi.floorAt?.(e.clientX, e.clientY);
    // off the floor: keep the row as it was rather than dropping it
    if (!p) return;
    let poses: Pose[];
    if (curves) {
      const distances = curves.map(({ end: [x, y] }) => Math.hypot(p[0] - x, p[1] - y));
      const arc = curves[distances.indexOf(Math.min(...distances))];
      builder.getState().setRow({ def: arc.def, from: start.from, poses: [arc.pose] });
      return;
    } else {
      poses = dir ? rowAlong(start.from, dir, p) : rowTo(start.from, p);
    }
    builder.getState().setRow({ def: start.def, from: start.from, poses });
  };

  const finish = (commit: boolean, moved: boolean) => {
    const s = builder.getState();
    const row = s.row;
    s.setRow(null);
    if (commit && (moved || dir) && row?.poses.length) s.addRow(row.def, row.poses);
  };
  track(start, onMove, finish);
}
