// The world a student builds, kept outside React so dragging one piece doesn't re-render the page.
// Only `items` goes into the undo history; selection, the piece being dragged and the mode don't.
// It lives in memory: a reload starts an empty world. Worlds saved in a project come back with it.

import { temporal } from "zundo";
import { createStore } from "zustand/vanilla";

import { BLOCK, getDef, isBlock } from "./catalog";
import { sameBlock, turnBlock } from "./grid";

import type { Pose } from "./geom";

export interface Item extends Pose {
  id: string;
  def: string;
}

/** A piece following the pointer: an existing item (`id`) or a new one from the palette (`id` null). */
export interface Drag extends Pose {
  id: string | null;
  def: string;
  /** False while the pointer is off the floor, e.g. still over the palette. */
  visible: boolean;
}

/** A row of blocks being drawn from a block's end: shown faint until the pointer lets go. */
export interface Row {
  def: string;
  from: [number, number];
  poses: Pose[];
}

export type BuildMode = "build" | "play";

export interface BuilderState {
  name: string;
  items: Item[];
  selected: string[];
  drag: Drag | null;
  row: Row | null;
  /** A palette piece armed by a tap: the next tap on the floor places it. */
  placing: string | null;
  mode: BuildMode;
  cameraView: "frame" | "top";

  add(def: string, pose: Pose): string;
  /** Adds blocks in one undo step, skipping any already there. */
  addRow(def: string, poses: Pose[]): void;
  update(id: string, pose: Pose): void;
  remove(id: string): void;
  select(ids: string[]): void;
  setDrag(drag: Drag | null): void;
  setRow(row: Row | null): void;
  setPlacing(def: string | null): void;
  setMode(mode: BuildMode): void;
  rename(name: string): void;
  rotateSelected(delta: number): void;
  nudgeSelected(dx: number, dy: number): void;
  /** Moves the selected pieces together, or not at all if a block would land on one that stays. */
  moveSelected(dx: number, dy: number): void;
  removeSelected(): void;
  clear(): void;
  /** Replaces the world with another one. Undo can't go back to the one before. */
  load(name: string, items: Item[]): void;
}

/** The selected piece, when it is the only one. */
export const onlySelected = (s: BuilderState) => (s.selected.length === 1 ? s.items.find((it) => it.id === s.selected[0]) : undefined);

let counter = 0;
const newId = () => `i${++counter}-${Date.now().toString(36)}`;

export const builder = createStore<BuilderState>()(
  temporal(
    (set, get) => ({
      name: "My world",
      items: [],
      selected: [],
      drag: null,
      row: null,
      placing: null,
      mode: "build",
      cameraView: "frame",

      add(def, pose) {
        // One robot per world: placing it again moves the one already there.
        if (getDef(def)?.kind === "robot") {
          const robot = get().items.find((it) => getDef(it.def)?.kind === "robot");
          if (robot) {
            get().update(robot.id, pose);
            set({ selected: [robot.id] });
            return robot.id;
          }
        }
        // A block where the same block already is would be invisible and doubled in the physics.
        const twin = isBlock(getDef(def)) ? get().items.find((it) => sameBlock(it, def, pose)) : undefined;
        if (twin) {
          set({ selected: [twin.id] });
          return twin.id;
        }
        const id = newId();
        set((s) => ({ items: [...s.items, { id, def, x: pose.x, y: pose.y, rot: pose.rot }], selected: [id] }));
        return id;
      },
      addRow(def, poses) {
        const items = get().items;
        const fresh = poses.filter((p) => !items.some((it) => sameBlock(it, def, p)));
        if (!fresh.length) return;
        const added = fresh.map((p) => ({ id: newId(), def, x: p.x, y: p.y, rot: p.rot }));
        set((s) => ({ items: [...s.items, ...added], selected: [added[added.length - 1].id] }));
      },
      update(id, pose) {
        const { items } = get();
        const item = items.find((it) => it.id === id);
        if (!item || (item.x === pose.x && item.y === pose.y && item.rot === pose.rot)) return;
        // Dragging, nudging and turning must respect the same occupied edges as adding.
        if (isBlock(getDef(item.def)) && items.some((it) => it.id !== id && sameBlock(it, item.def, pose))) return;
        set({ items: items.map((it) => (it.id === id ? { ...it, x: pose.x, y: pose.y, rot: pose.rot } : it)) });
      },
      remove(id) {
        set((s) => ({ items: s.items.filter((it) => it.id !== id), selected: s.selected.filter((other) => other !== id) }));
      },
      select(selected) {
        set({ selected });
      },
      setDrag(drag) {
        set({ drag });
      },
      setRow(row) {
        set({ row });
      },
      setPlacing(placing) {
        set({ placing });
      },
      setMode(mode) {
        set({ mode, drag: null, row: null, placing: null });
      },
      rename(name) {
        set({ name });
      },
      rotateSelected(delta) {
        const it = onlySelected(get());
        if (!it) return;
        if (isBlock(getDef(it.def))) return get().update(it.id, turnBlock(it, delta));
        get().update(it.id, { ...it, rot: Math.atan2(Math.sin(it.rot + delta), Math.cos(it.rot + delta)) });
      },
      nudgeSelected(dx, dy) {
        const { items, selected, moveSelected } = get();
        // Blocks move a whole grid step in the nudged direction.
        if (items.some((it) => selected.includes(it.id) && isBlock(getDef(it.def)))) moveSelected(Math.sign(dx) * BLOCK, Math.sign(dy) * BLOCK);
        else moveSelected(dx, dy);
      },
      moveSelected(dx, dy) {
        const { items, selected } = get();
        const moved = items.filter((it) => selected.includes(it.id)).map((it) => ({ ...it, x: it.x + dx, y: it.y + dy }));
        if (!moved.length || (!dx && !dy)) return;
        const staying = items.filter((it) => !selected.includes(it.id));
        if (moved.some((m) => isBlock(getDef(m.def)) && staying.some((it) => sameBlock(it, m.def, m)))) return;
        set({ items: items.map((it) => moved.find((m) => m.id === it.id) ?? it) });
      },
      removeSelected() {
        const { items, selected } = get();
        if (selected.length) set({ items: items.filter((it) => !selected.includes(it.id)), selected: [] });
      },
      clear() {
        set({ items: [], selected: [], drag: null, row: null, placing: null });
      },
      load(name, items) {
        set({ name, items, selected: [], drag: null, row: null, placing: null });
        builder.temporal.getState().clear();
      },
    }),
    {
      partialize: (s) => ({ items: s.items }),
      equality: (a, b) => a.items === b.items,
      limit: 100,
    },
  ),
);

export const undo = () => builder.temporal.getState().undo();
export const redo = () => builder.temporal.getState().redo();

declare global {
  interface Window {
    __oboBuilder?: typeof builder;
  }
}
// for debugging and advanced lessons, like window.__oboPlayground
if (typeof window !== "undefined") window.__oboBuilder = builder;
