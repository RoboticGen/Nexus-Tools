// Dragging pieces: from the palette into the world, or around the world, and drawing a row of
// blocks from a block's end. Listeners sit on the window, so a drag that starts on a palette tile
// keeps working over the 3D view, with mouse or touch.

import { Vector2 } from "three";

import { BLOCK, getDef, isBlock } from "@/builder/catalog";
import { snapTo } from "@/builder/geom";
import { blockEnds, blocksToward, curveExtensions, endNear, isUpright, OBJECT_GRID, place, rowAlong, rowTo, stepBlock } from "@/builder/grid";
import { builder, type Item } from "@/builder/store";

import type { Pose } from "@/builder/geom";
import type { CameraControlsImpl } from "@react-three/drei";

/** Filled in by the builder scene while it is mounted. */
export const sceneApi: {
  floorAt: ((clientX: number, clientY: number) => [number, number] | null) | null;
  /** The id of the piece at a point of the screen. */
  pieceAt: ((clientX: number, clientY: number) => string | null) | null;
  controls: CameraControlsImpl | null;
  frame: (() => void) | null;
  top: (() => void) | null;
} = { floorAt: null, pieceAt: null, controls: null, frame: null, top: null };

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

/**
 * Selects every piece the pointer passes over, on top of those already selected. From a wall or line it
 * also selects the straight row up to beside the pointer, like drawing a row. A tap adds or removes one piece.
 */
export function startSelect(press: Press) {
  active?.();
  setOrbit(false);
  // The last straight block passed over in each direction: a row goes on from it, past the bends and branches.
  const rowStarts = new Map<boolean, Item>();
  let last = new Vector2(press.clientX, press.clientY);
  const onMove = (e: PointerEvent) => {
    const { items, selected, select } = builder.getState();
    const found = new Set(selected);
    const next = new Vector2(e.clientX, e.clientY);
    // The pointer can jump over a thin wall between two events, so look along the way too.
    const steps = Math.ceil(last.distanceTo(next) / START_PX);
    for (let i = 0; i <= steps; i++) {
      const { x, y } = last.clone().lerp(next, i / Math.max(steps, 1));
      const id = sceneApi.pieceAt?.(x, y);
      const piece = items.find((it) => it.id === id);
      if (!piece) continue;
      found.add(piece.id);
      const def = getDef(piece.def);
      if (!isBlock(def) || def?.curved) continue;
      const upright = isUpright(piece.rot);
      rowStarts.set(upright, piece);
      // Cutting across a bend skips the blocks at its corner: add them, if they do join the two rows.
      const other = rowStarts.get(!upright);
      if (!other) continue;
      const corner: [number, number] = upright ? [piece.x, other.y] : [other.x, piece.y];
      const link = blocksToward(items, piece, corner);
      if (link.length && endNear(link[link.length - 1], corner, 0.001)) for (const it of link) found.add(it.id);
    }
    last = next;
    const p = sceneApi.floorAt?.(e.clientX, e.clientY);
    if (p) for (const start of rowStarts.values()) for (const it of blocksToward(items, start, p)) found.add(it.id);
    if (found.size > selected.length) select([...found]);
  };
  const finish = (commit: boolean, moved: boolean) => {
    const id = sceneApi.pieceAt?.(press.clientX, press.clientY);
    if (!commit || moved || !id) return;
    const { selected, select } = builder.getState();
    select(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);
  };
  track(press, onMove, finish);
}

export function startDrag(start: DragStart) {
  active?.();
  if (!getDef(start.def)) return;
  const fromPalette = start.id === null;
  // pressing a piece in the world must never orbit the camera, even before it moves
  if (!fromPalette) setOrbit(false);
  // A piece that is part of a selection takes the others along, in whole grid steps if any is a block.
  const { items, selected } = builder.getState();
  const lead = selected.length > 1 ? items.find((it) => it.id === start.id) : undefined;
  const step = items.some((it) => selected.includes(it.id) && isBlock(getDef(it.def))) ? BLOCK : OBJECT_GRID;

  const onMove = (e: PointerEvent) => {
    setOrbit(false);
    const s = builder.getState();
    const p = sceneApi.floorAt?.(e.clientX, e.clientY) ?? null;
    const rot = s.drag?.rot ?? start.rot;
    if (!p) {
      s.setDrag({ id: start.id, def: start.def, x: 0, y: 0, rot, visible: false });
      return;
    }
    const [x, y] = [p[0] + start.offset[0], p[1] + start.offset[1]];
    const at = lead
      ? { x: lead.x + snapTo(x - lead.x, step), y: lead.y + snapTo(y - lead.y, step), rot }
      : place(start.def, { x, y, rot: start.rot }, !fromPalette);
    s.setDrag({ id: start.id, def: start.def, ...at, visible: true });
  };

  const finish = (commit: boolean, moved: boolean) => {
    const s = builder.getState();
    const d = s.drag;
    s.setDrag(null);
    if (commit && moved && d?.visible) {
      if (lead) s.moveSelected(d.x - lead.x, d.y - lead.y);
      else if (start.id) s.update(start.id, d);
      else s.add(start.def, d);
      s.setPlacing(null);
    } else if (commit && !moved && fromPalette) {
      // a tap on a tile: the next tap on the floor puts the piece there
      s.setPlacing(s.placing === start.def ? null : start.def);
    } else if (commit && !moved && lead) {
      s.select([lead.id]); // a tap on one of several selects just that one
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
