// Dragging pieces: from the palette into the world, or around the world. Listeners sit on the
// window, so a drag that starts on a palette tile keeps working over the 3D view, with mouse or touch.

import { getDef } from "@/builder/catalog";
import { place } from "@/builder/sockets";
import { builder } from "@/builder/store";

import type { CameraControlsImpl } from "@react-three/drei";

/** Filled in by the builder scene while it is mounted. */
export const sceneApi: {
  floorAt: ((clientX: number, clientY: number) => [number, number] | null) | null;
  controls: CameraControlsImpl | null;
  frame: (() => void) | null;
  top: (() => void) | null;
} = { floorAt: null, controls: null, frame: null, top: null };

const START_PX = 6; // a press that moves less than this is a tap, not a drag

export interface DragStart {
  def: string;
  /** The item being moved, or null for a new piece from the palette. */
  id: string | null;
  rot: number;
  /** From the pointer's floor point to the piece's origin, so it doesn't jump under the finger. */
  offset: [number, number];
  clientX: number;
  clientY: number;
  pointerId: number;
}

let active: (() => void) | null = null;

function setOrbit(enabled: boolean) {
  const c = sceneApi.controls;
  if (!c) return;
  c.enabled = enabled;
  // disabling clears touch-action; keep the canvas from scrolling the page mid-drag
  (c as unknown as { _domElement?: HTMLElement })._domElement?.style.setProperty("touch-action", "none");
}

export function startDrag(start: DragStart) {
  active?.();
  if (!getDef(start.def)) return;
  const fromPalette = start.id === null;
  let moved = false;
  // pressing a piece in the world must never orbit the camera, even before it moves
  if (!fromPalette) setOrbit(false);

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return;
    if (!moved && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < START_PX) return;
    moved = true;
    setOrbit(false);
    const s = builder.getState();
    const p = sceneApi.floorAt?.(e.clientX, e.clientY) ?? null;
    const rot = s.drag?.rot ?? start.rot;
    if (!p) {
      s.setDrag({ id: start.id, def: start.def, x: 0, y: 0, rot, visible: false, target: null });
      return;
    }
    const at = place(start.def, { x: p[0] + start.offset[0], y: p[1] + start.offset[1], rot: start.rot }, s.items, start.id);
    s.setDrag({ id: start.id, def: start.def, x: at.x, y: at.y, rot: at.rot, visible: true, target: at.target && [at.target.x, at.target.y] });
  };

  const finish = (commit: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    active = null;
    setOrbit(true);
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
  const onUp = (e: PointerEvent) => e.pointerId === start.pointerId && finish(true);
  const onCancel = (e: PointerEvent) => e.pointerId === start.pointerId && finish(false);

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  active = () => finish(false);
}
