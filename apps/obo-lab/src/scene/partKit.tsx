// Small building blocks shared by the part models.

import {useMemo} from 'react';
import * as THREE from 'three';
import {P} from '../board/layout';
import {PARTS, type PartType} from '../circuit/parts';

export const SOCKET_Y = 10.1;
export const metal = {color: '#c9ced6', metalness: 0.85, roughness: 0.3} as const;

// ---------------------------------------------------------------------------------- shared bits

export function Leg({x, z, top, bottom = -1.2, r = 0.26}: {x: number; z: number; top: number; bottom?: number; r?: number}) {
  const h = top - bottom;
  return (
    <mesh position={[x, bottom + h / 2, z]}>
      <cylinderGeometry args={[r, r, h, 6]} />
      <meshStandardMaterial {...metal} />
    </mesh>
  );
}

export function Lead({from, to, r = 0.26}: {from: [number, number, number]; to: [number, number, number]; r?: number}) {
  const {pos, quat, len} = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return {pos: a.add(b).multiplyScalar(0.5), quat: q, len: d.length()};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...from, ...to]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 6]} />
      <meshStandardMaterial {...metal} />
    </mesh>
  );
}

export const legsOf = (type: PartType) => PARTS[type].legs.map((l) => [l.dc * P, l.dr * P] as const);
