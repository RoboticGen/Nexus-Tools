// Moving a dragged part. Both the work plane and the part itself feed this: while the pointer is
// over a part, the part keeps the pointer and the plane under it stops hearing it.

import * as THREE from 'three';

import {nearestSocket} from '../circuit/sockets';
import {blocked, useStore} from '../store';
import {ix} from './ix';

export const PLANE_Y = 10.1;
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLANE_Y);
const hit = new THREE.Vector3();

/** where the pointer ray meets the work plane, even when it hit something above it first */
export function planePoint(ray: THREE.Ray) {
  return ray.intersectPlane(plane, hit);
}

export function snapPart(px: number, pz: number, offX: number, offZ: number) {
  const s = nearestSocket(px + offX, pz + offZ, 4);
  return s ? {x: s.x, z: s.z, snapped: true} : {x: px + offX, z: pz + offZ, snapped: false};
}

export function dragTo(x: number, z: number, clientX: number, clientY: number) {
  const d = ix.drag;
  if (!d) return;
  const part = useStore.getState().parts.find((p) => p.id === d.id);
  if (!part) return;
  if (Math.hypot(clientX - d.startX, clientY - d.startZ) > 4) d.moved = true;
  if (!d.moved) return;
  const s = snapPart(x, z, d.offX, d.offZ);
  d.x = s.x;
  d.z = s.z;
  d.reason = s.snapped ? blocked({...part, x: s.x, z: s.z}, part.id) : 'Drop it on a breadboard';
  d.ok = !d.reason;
}
