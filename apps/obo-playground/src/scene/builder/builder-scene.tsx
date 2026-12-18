"use client";

// Build mode's 3D view: an endless floor, the placed pieces, the one being dragged, free sockets to
// aim for, and a free-orbit camera (one finger turns, two pan and zoom; a finger on a piece moves it).

import { CameraControls, Grid } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useStore } from "zustand";

import { getDef, type PieceDef } from "@/builder/catalog";
import { toWorld } from "@/builder/geom";
import { freeSockets, placeAtTap } from "@/builder/sockets";
import { builder, redo, undo, type Item } from "@/builder/store";
import { checkWorld } from "@/builder/validate";

import { sceneApi, startDrag } from "./interaction";
import { PieceVisual } from "./piece-visual";

import type { SceneColors } from "../world-scene";
import type { CameraControlsImpl } from "@react-three/drei";

const SELECTED = "#43b268";
const BAD = "#dc2626";
const SOCKET = "#fdb713";
const NUDGE = 0.01;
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
      else if (k === "r") s.rotateSelected(e.shiftKey ? -TURN : TURN);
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
    <group position={[item.x, 0, -item.y]} rotation-y={item.rot} onPointerDown={onPointerDown}>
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

const tmp = new THREE.Vector3();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export function BuilderScene({ colors }: { colors: SceneColors }) {
  const items = useStore(builder, (s) => s.items);
  const selected = useStore(builder, (s) => s.selected);
  const drag = useStore(builder, (s) => s.drag);
  const placing = useStore(builder, (s) => s.placing);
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
    const fit = (top: boolean) => {
      const c = controls.current;
      if (!c) return;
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
      sceneApi.floorAt = null;
      sceneApi.controls = null;
      sceneApi.frame = null;
      sceneApi.top = null;
    };
  }, [get]);

  const dragDef = drag ? getDef(drag.def) : undefined;
  const sockets = useMemo(
    () => (dragDef && (dragDef.kind === "wall" || dragDef.kind === "tape") ? freeSockets(items, dragDef.kind, drag?.id ?? null) : []),
    [items, dragDef, drag?.id],
  );
  const badRobot = check.robot && check.problem ? check.robot.id : undefined;

  // A tap on empty floor places the armed piece there, or clears the selection.
  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // that was an orbit
    const s = builder.getState();
    if (!s.placing) return s.select(null);
    const at = placeAtTap(s.placing, [e.point.x, -e.point.z], s.items);
    s.add(s.placing, at);
    s.setPlacing(null);
  };

  return (
    <>
      <CameraControls ref={controls} makeDefault minDistance={0.15} maxDistance={30} maxPolarAngle={Math.PI / 2 - 0.05} smoothTime={0.2} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={onFloorClick}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color={colors.floor} roughness={1} />
      </mesh>
      <Grid
        infiniteGrid
        cellSize={0.1}
        sectionSize={0.5}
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
      {sockets.map((s, i) => {
        const hit = drag?.target && Math.hypot(drag.target[0] - s.x, drag.target[1] - s.y) < 0.003;
        return (
          <mesh key={i} position={[s.x, 0.004, -s.y]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[hit ? 0.022 : 0.015, 24]} />
            <meshBasicMaterial color={SOCKET} transparent opacity={hit ? 1 : 0.7} depthWrite={false} />
          </mesh>
        );
      })}
      {placing && <PlacingHint def={placing} />}
    </>
  );
}

// While a tile is armed, show where its free ends are, so a child knows where to tap.
function PlacingHint({ def }: { def: string }) {
  const items = useStore(builder, (s) => s.items);
  const d = getDef(def);
  if (!d || !(d.kind === "wall" || d.kind === "tape")) return null;
  return freeSockets(items, d.kind).map((s, i) => {
    const [x, y] = toWorld({ x: s.x, y: s.y, rot: s.a }, [0.04, 0]);
    return (
      <mesh key={i} position={[x, 0.004, -y]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.015, 24]} />
        <meshBasicMaterial color={SOCKET} transparent opacity={0.8} depthWrite={false} />
      </mesh>
    );
  });
}
