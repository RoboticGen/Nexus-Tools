// Three.js objects for builder pieces, shared by the 3D scene and the palette thumbnails.
// Built in the piece's own frame and mapped to three's axes: physics (x, y, z) is three (x, z, -y).

import * as THREE from "three";

import { TAPE_W, type PieceDef } from "@/builder/catalog";
import { WALL_H, WALL_T } from "@/sim/mujoco-world";

import type { Point } from "@/sim/track";

export interface PieceColors {
  wall: string;
  tape: string;
}

function material(color: string) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
}

// One box per path segment; walls run a thickness past each end so joints come out solid.
function strips(def: PieceDef, color: string, width: number, height: number, lift: number): THREE.Group {
  const group = new THREE.Group();
  const mat = material(color);
  for (const path of def.paths) {
    for (let i = 1; i < path.length; i++) {
      const [x1, y1] = path[i - 1];
      const [x2, y2] = path[i];
      const len = Math.hypot(x2 - x1, y2 - y1);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + width, height, width), mat);
      mesh.position.set((x1 + x2) / 2, lift + height / 2, -(y1 + y2) / 2);
      mesh.rotation.y = Math.atan2(y2 - y1, x2 - x1);
      mesh.castShadow = height > 0.01;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

/** The floor shape of a band along a curve, `half` wide to each side and past each end. */
export function bandShape(path: Point[], half: number): THREE.Shape {
  const sides = path.map(([x, y], i) => {
    const [x1, y1] = path[Math.max(i - 1, 0)];
    const [x2, y2] = path[Math.min(i + 1, path.length - 1)];
    const along = new THREE.Vector2(x2 - x1, y2 - y1).setLength(half);
    const at = new THREE.Vector2(x, y).addScaledVector(along, i === 0 ? -1 : i === path.length - 1 ? 1 : 0);
    const across = new THREE.Vector2(-along.y, along.x);
    return { left: at.clone().add(across), right: at.clone().sub(across) };
  });
  return new THREE.Shape([...sides.map((s) => s.left), ...sides.reverse().map((s) => s.right)]);
}

/** A new object for a wall, line or object piece; the robot and uploads are drawn elsewhere. */
export function buildPiece(def: PieceDef, colors: PieceColors): THREE.Group {
  if (def.kind === "wall") return strips(def, colors.wall, WALL_T * 2, WALL_H, 0);
  if (def.kind === "tape") return strips(def, colors.tape, TAPE_W, 0.0005, 0.002);
  const group = new THREE.Group();
  for (const p of def.parts) {
    const [x, y, z] = p.at;
    const mesh =
      p.shape === "box"
        ? new THREE.Mesh(new THREE.BoxGeometry(p.size[0], p.size[2], p.size[1]), material(p.color))
        : new THREE.Mesh(new THREE.CylinderGeometry(p.rTop ?? p.r, p.r, p.h, 24), material(p.color));
    const h = p.shape === "box" ? p.size[2] : p.h;
    mesh.position.set(x, z + h / 2, -y);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Frees the geometries and materials of an object made by buildPiece. */
export function disposePiece(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
  });
}

/** Makes every material see-through, for the piece still being placed. */
export function makeGhost(obj: THREE.Object3D, opacity = 0.55) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const see = (m: THREE.Material) => {
      const c = m.clone();
      c.transparent = true;
      c.opacity = opacity;
      c.depthWrite = false;
      return c;
    };
    // Keep a single material single: a box given a one-item list draws only its first face.
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(see) : see(mesh.material);
    mesh.castShadow = false;
  });
}
