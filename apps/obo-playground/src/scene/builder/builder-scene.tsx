"use client";

// Build mode's 3D view: an endless floor with the 20 cm block grid, the placed pieces, the one being
// dragged, the row being drawn, handles on the selected block's ends, and a free-orbit camera (one
// finger turns, two pan and zoom; a finger on a piece moves it, on a block's end draws a row).

import { CameraControls, Grid } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useStore } from "zustand";

import { BLOCK, getDef, isBlock, type PieceDef } from "@/builder/catalog";
import { blockEnds, curveExtensions, endNear, growOptions, place, sameBlock, stepBlock } from "@/builder/grid";
import { builder, redo, undo, type Item } from "@/builder/store";
import { checkWorld } from "@/builder/validate";

import { BuildMarker } from "./build-marker";
import { sceneApi, startDrag, startRowDrag } from "./interaction";
import { PieceVisual } from "./piece-visual";

import type { PieceColors } from "./meshes";
import type { SceneColors } from "../world-scene";
import type { CameraControlsImpl } from "@react-three/drei";

const SELECTED = "#43b268";
const BAD = "#dc2626";
const NUDGE = 0.01;
/** A press this close to a block's end draws a row from it; nearer the middle it moves the block. */
const END_REACH = 0.05;
const ROW_OPACITY = 0.35;
const GROW_OPACITY = 0.25;
const TURN = Math.PI / 4;

/** How far the built world reaches from the origin, for the camera and the shadows. */
export function builtExtent(items: Item[]): number {
  let ext = 0.6;
  for (const it of items) {
    const def = getDef(it.def);
    const r = def ? Math.hypot(def.footprint.hx, def.footprint.hy) : 0;
    ext = Math.max(ext, Math.abs(it.x) + r, Math.abs(it.y) + r);
  }
  return ext + 0.2;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || !!target.closest(".injectionDiv, .blocklyWidgetDiv"));

function useBuilderKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const s = builder.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") (e.shiftKey ? redo : undo)();
      else if (mod && k === "y") redo();
      else if (mod) return;
      else if (e.key === "Delete" || e.key === "Backspace") s.removeSelected();
      else if (k === "r") s.rotateSelected(e.shiftKey ? TURN : -TURN);
      else if (k === "f") sceneApi.frame?.();
      else if (e.key === "Escape") {
        s.select(null);
        s.setPlacing(null);
      } else if (e.key.startsWith("Arrow") && s.selected) {
        const d = { ArrowUp: [0, NUDGE], ArrowDown: [0, -NUDGE], ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0] }[e.key];
        if (!d) return;
        s.nudgeSelected(d[0], d[1]);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
}

// A flat patch under the piece: green when selected, red when the robot can't start there.
function Footprint({ def, color }: { def: PieceDef; color: string }) {
  const { cx, cy, hx, hy } = def.footprint;
  return (
    <mesh position={[cx, 0.003, -cy]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[hx * 2 + 0.02, hy * 2 + 0.02]} />
      <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
    </mesh>
  );
}

function PlacedItem({ item, colors, selected, bad }: { item: Item; colors: SceneColors; selected: boolean; bad: boolean }) {
  const def = getDef(item.def);
  if (!def) return null;
  const { cx, cy, hx, hy, h } = def.footprint;
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button > 0) return; // right button pans
    e.stopPropagation();
    builder.getState().select(item.id);
    builder.getState().setPlacing(null);
    const p = sceneApi.floorAt?.(e.nativeEvent.clientX, e.nativeEvent.clientY);
    const end = p && endNear(item, p, def.curved ? Math.min(END_REACH, def.arcSteps! * 0.006) : END_REACH);
    if (end) {
      startRowDrag({ item, def: item.def, from: end, clientX: e.nativeEvent.clientX, clientY: e.nativeEvent.clientY, pointerId: e.pointerId });
      return;
    }
    startDrag({
      def: item.def,
      id: item.id,
      rot: item.rot,
      offset: p ? [item.x - p[0], item.y - p[1]] : [0, 0],
      clientX: e.nativeEvent.clientX,
      clientY: e.nativeEvent.clientY,
      pointerId: e.pointerId,
    });
  };
  return (
    <group position={[item.x, 0, -item.y]} rotation-y={item.rot} onPointerDown={onPointerDown} onClick={keepClick}>
      <PieceVisual def={def} colors={colors} />
      {/* an easy target for fingers, even on a flat line piece */}
      <mesh position={[cx, Math.max(h, 0.03) / 2, -cy]}>
        <boxGeometry args={[hx * 2 + 0.02, Math.max(h, 0.03), hy * 2 + 0.02]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      {(selected || bad) && <Footprint def={def} color={bad ? BAD : SELECTED} />}
    </group>
  );
}

// The floor sits under every piece, so it gets their clicks too and would clear the selection a
// press on a piece just made. Pieces, faint blocks and handles keep their clicks to themselves.
const keepClick = (e: ThreeEvent<MouseEvent>) => e.stopPropagation();

const tmp = new THREE.Vector3();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export function BuilderScene({ colors }: { colors: SceneColors }) {
  const items = useStore(builder, (s) => s.items);
  const selected = useStore(builder, (s) => s.selected);
  const drag = useStore(builder, (s) => s.drag);
  const row = useStore(builder, (s) => s.row);
  const check = useMemo(() => checkWorld(items), [items]);
  const controls = useRef<CameraControlsImpl>(null);
  const get = useThree((s) => s.get);
  const pieceColors = useMemo(() => ({ wall: colors.wall, tape: colors.tape }), [colors.wall, colors.tape]);
  useBuilderKeys();

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    sceneApi.floorAt = (clientX, clientY) => {
      const { gl, camera } = get();
      const r = gl.domElement.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(floorPlane, tmp) ? [tmp.x, -tmp.z] : null;
    };
    sceneApi.controls = controls.current;
    // Zooms on the floor under the pointer. CameraControls' own dollyToCursor aims at the depth of the
    // view's centre instead, which in a tilted view takes the camera through the floor.
    const onWheel = (e: WheelEvent) => {
      const c = controls.current;
      const at = sceneApi.floorAt?.(e.clientX, e.clientY);
      if (!c?.enabled || !at) return;
      const floor = new THREE.Vector3(at[0], 0, -at[1]);
      const pos = c.getPosition(new THREE.Vector3());
      const target = c.getTarget(new THREE.Vector3());
      const distance = pos.distanceTo(target);
      // Near the horizon one notch would jump metres: leave that, and the sky, to CameraControls.
      if (pos.distanceTo(floor) > distance * 4) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // The same step per notch as CameraControls.
      const next = THREE.MathUtils.clamp(distance * 0.95 ** (-e.deltaY / (e.deltaMode === 1 ? 3 : 30)), c.minDistance, c.maxDistance);
      pos.sub(floor).multiplyScalar(next / distance).add(floor);
      target.sub(floor).multiplyScalar(next / distance).add(floor);
      void c.setLookAt(...pos.toArray(), ...target.toArray(), true);
    };
    const canvas = get().gl.domElement;
    canvas.addEventListener("wheel", onWheel, { capture: true, passive: false });
    const fit = (top: boolean) => {
      const c = controls.current;
      if (!c) return;
      builder.setState({ cameraView: top ? "top" : "frame" });
      const its = builder.getState().items;
      let [x0, x1, y0, y1] = [-0.5, 0.5, -0.5, 0.5];
      if (its.length) {
        [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (const it of its) {
          x0 = Math.min(x0, it.x - 0.15);
          x1 = Math.max(x1, it.x + 0.15);
          y0 = Math.min(y0, it.y - 0.15);
          y1 = Math.max(y1, it.y + 0.15);
        }
      }
      const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
      const r = Math.max(x1 - x0, y1 - y0) / 2 + 0.1;
      const d = r / Math.tan((25 * Math.PI) / 180);
      if (top) void c.setLookAt(cx, d, -cy + 0.001, cx, 0, -cy, true);
      else void c.setLookAt(cx, d * 0.7, -cy + d * 0.75, cx, 0, -cy, true);
    };
    sceneApi.frame = () => fit(false);
    sceneApi.top = () => fit(true);
    fit(false);
    return () => {
      canvas.removeEventListener("wheel", onWheel, { capture: true });
      sceneApi.floorAt = null;
      sceneApi.controls = null;
      sceneApi.frame = null;
      sceneApi.top = null;
    };
  }, [get]);

  const dragDef = drag ? getDef(drag.def) : undefined;
  const selectedItem = items.find((it) => it.id === selected);
  const rowDef = row ? getDef(row.def) : undefined;
  const badRobot = check.robot && check.problem ? check.robot.id : undefined;

  // Whether the press began on the floor itself, nothing in front of it. A tapped faint block turns
  // into a real one before the click arrives, so it can't stop that click; this check can.
  const floorPressed = useRef(false);
  useEffect(() => {
    // Every press starts as "not the floor"; the floor's own handler, which runs later, sets it.
    const reset = () => (floorPressed.current = false);
    window.addEventListener("pointerdown", reset, true);
    return () => window.removeEventListener("pointerdown", reset, true);
  }, []);
  const onFloorDown = (e: ThreeEvent<PointerEvent>) => {
    floorPressed.current = e.intersections[0]?.eventObject === e.eventObject;
  };

  // A tap on empty floor places the armed piece there, or clears the selection.
  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (!floorPressed.current) return; // the press was on a piece, a faint block or a handle
    if (e.delta > 6) return; // that was an orbit
    const s = builder.getState();
    if (!s.placing) return s.select(null);
    s.add(s.placing, place(s.placing, { x: e.point.x, y: -e.point.z, rot: 0 }, false));
    s.setPlacing(null);
  };

  return (
    <>
      <CameraControls ref={controls} makeDefault minDistance={0.15} maxDistance={30} maxPolarAngle={Math.PI / 2 - 0.05} smoothTime={0.2} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow onPointerDown={onFloorDown} onClick={onFloorClick}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color={colors.floor} roughness={1} />
      </mesh>
      <Grid
        infiniteGrid
        cellSize={BLOCK}
        sectionSize={BLOCK * 5}
        cellColor={colors.grid}
        sectionColor={colors.wall}
        sectionThickness={0.8}
        fadeDistance={25}
        position-y={0.001}
      />
      {items.map((it) =>
        it.id === drag?.id && drag.visible ? null : (
          <PlacedItem key={it.id} item={it} colors={colors} selected={it.id === selected} bad={it.id === badRobot} />
        ),
      )}
      {drag?.visible && dragDef && (
        <group position={[drag.x, 0, -drag.y]} rotation-y={drag.rot}>
          <PieceVisual def={dragDef} colors={pieceColors} ghost={drag.id === null} />
          <Footprint def={dragDef} color={SELECTED} />
        </group>
      )}
      {/* the row being drawn: faint blocks, except where that block already stands */}
      {rowDef &&
        row!.poses
          .filter((p) => !items.some((it) => sameBlock(it, row!.def, p)))
          .map((p, i) => (
            <group key={i} position={[p.x, 0, -p.y]} rotation-y={p.rot}>
              <PieceVisual def={rowDef} colors={pieceColors} ghost ghostOpacity={ROW_OPACITY} />
            </group>
          ))}
      {!drag && !row && selectedItem && isBlock(getDef(selectedItem.def)) && (
        <>
          <GrowGhosts item={selectedItem} items={items} colors={pieceColors} />
          <EndHandles item={selectedItem} />
        </>
      )}
    </>
  );
}

// The selected block's ends: grab one and drag to draw a row of the same block from it.
function EndHandles({ item }: { item: Item }) {
  const ends = blockEnds(item);
  const def = getDef(item.def)!;
  const height = def.footprint.h;
  const reach = def.curved ? Math.min(END_REACH, def.arcSteps! * 0.006) : END_REACH;
  return ends.map(([x, y], i) => {
    const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
      if (e.button > 0) return;
      e.stopPropagation();
      const { clientX, clientY } = e.nativeEvent;
      startRowDrag({ item, def: item.def, from: [x, y], clientX, clientY, pointerId: e.pointerId });
    };
    return (
      <group key={`${x},${y}`} onClick={keepClick}>
        <BuildMarker from={ends[i]} to={ends[1 - i]} height={height} onPointerDown={onPointerDown} />
        {/* a bigger, invisible target for fingers */}
        <mesh position={[x, height / 2, -y]} visible={false} onPointerDown={onPointerDown}>
          <cylinderGeometry args={[reach, reach, height + 0.01, 16]} />
        </mesh>
      </group>
    );
  });
}

// Clash of Clans style: a faint block on every free side of the selected block's ends, with a green
// arrow pointing the way it grows. Tap one to add it, or drag it out along its arrow to add a row.
function GrowGhosts({ item, items, colors }: { item: Item; items: Item[]; colors: PieceColors }) {
  const def = getDef(item.def);
  if (!def) return null;
  return growOptions(items, item).map(({ from, dir }) => {
    const arc = def.curved ? curveExtensions(item, from)[0] : null;
    const pose = arc?.pose ?? stepBlock(from, dir);
    const preview = arc ? getDef(arc.def)! : def;
    const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
      if (e.button > 0) return;
      e.stopPropagation();
      const { clientX, clientY } = e.nativeEvent;
      startRowDrag({ item, def: item.def, from, dir: [dir[0], dir[1]], clientX, clientY, pointerId: e.pointerId });
    };
    return (
      <group key={`${from[0]},${from[1]},${dir[0]},${dir[1]}`} onClick={keepClick}>
        <group position={[pose.x, 0, -pose.y]} rotation-y={pose.rot} onPointerDown={onPointerDown}>
          <PieceVisual def={preview} colors={colors} ghost ghostOpacity={GROW_OPACITY} />
          {/* the whole faint block is the target, a little taller than a line so fingers find it */}
          <mesh position={[preview.footprint.cx, 0.04, -preview.footprint.cy]} onPointerDown={onPointerDown}>
            <boxGeometry args={[preview.footprint.hx * 2, 0.08, Math.max(0.025, preview.footprint.hy * 2)]} />
            <meshBasicMaterial colorWrite={false} depthWrite={false} />
          </mesh>
        </group>
        <BuildMarker
          from={from}
          to={[from[0] + dir[0] * BLOCK, from[1] + dir[1] * BLOCK]}
          height={def.footprint.h}
          isArrow
          onPointerDown={onPointerDown}
        />
      </group>
    );
  });
}
