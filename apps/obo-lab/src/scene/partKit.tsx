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
  const [x1, y1, z1] = from;
  const [x2, y2, z2] = to;
  const {pos, quat, len} = useMemo(() => {
    const a = new THREE.Vector3(x1, y1, z1);
    const b = new THREE.Vector3(x2, y2, z2);
    const d = b.clone().sub(a);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return {pos: a.add(b).multiplyScalar(0.5), quat: q, len: d.length()};
  }, [x1, y1, z1, x2, y2, z2]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 6]} />
      <meshStandardMaterial {...metal} />
    </mesh>
  );
}

export const legsOf = (type: PartType) => PARTS[type].legs.map((l) => [l.dc * P, l.dr * P] as const);

// ---------------------------------------------------------------------------------- polarity

const badgeCache = new Map<string, THREE.Texture>();
/** a small round "+" / "−" sticker drawn on the breadboard next to a leg */
export function polarityBadge(sign: '+' | '-') {
  let t = badgeCache.get(sign);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = sign === '+' ? '#e5322d' : '#1f2a36';
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 8;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(18, 32);
  g.lineTo(46, 32);
  if (sign === '+') {
    g.moveTo(32, 18);
    g.lineTo(32, 46);
  }
  g.stroke();
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  badgeCache.set(sign, t);
  return t;
}

/** "+" and "−" stickers in front of two legs (local x positions), so polarity reads at a glance */
export function PolarityBadges({plus, minus}: {plus: number; minus: number}) {
  return (
    <>
      {([['+', plus], ['-', minus]] as const).map(([sign, x]) => (
        <mesh key={sign} position={[x, 0.07, 1.6]} rotation-x={-Math.PI / 2} renderOrder={2} userData={{keepOpaque: true}}>
          <circleGeometry args={[0.95, 20]} />
          <meshBasicMaterial map={polarityBadge(sign)} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}
