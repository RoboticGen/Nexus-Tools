// Transient interaction state read inside useFrame. Kept out of React so dragging a part at 120 Hz
// re-renders nothing.

import type {Vector3} from 'three';
import type {BoardSize} from '../circuit/boards';
import type {PartProps, PartType} from '../circuit/parts';

export const ix = {
  /** last pointer position on the work plane (world mm) */
  pointer: {x: 0, z: 0, on: false},
  /** part being dragged */
  drag: null as null | {id: string; offX: number; offZ: number; x: number; z: number; ok: boolean; reason?: string | null; moved: boolean; startX: number; startZ: number},
  /** part being placed from the tray */
  ghost: null as null | {type: PartType; props: PartProps; rot: number; x: number; z: number; ok: boolean; reason?: string | null; visible: boolean},
  /** where a breadboard being placed (or dragged) would land */
  boardGhost: null as null | {size: BoardSize; x: number; z: number; ok: boolean; reason?: string | null; visible: boolean},
  /** breadboard being dragged across the desk */
  boardDrag: null as null | {id: string; offX: number; offZ: number; moved: boolean; startX: number; startZ: number},
  /** pointer is over something that uses left-drag (part, hole), so the camera must not orbit */
  overInteractive: false,
  /** a wire drag started on this socket by pointerdown */
  wirePress: null as null | {socket: string; clientX: number; clientY: number},
  /** screen position of the pointer, for the DOM tooltip */
  client: {x: 0, y: 0},
  /** DOM controls pinned to 3D points (see ui/SensorChips) */
  chips: new Map<string, {el: HTMLElement; at: Vector3}>(),
  repositionChips: null as null | (() => void),
};
