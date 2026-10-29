// Jumper wires: a Dupont plug on each end and a soft arched cable between them. New wires draw
// themselves in from end to end.

import {useFrame, type ThreeEvent} from '@react-three/fiber';
import {memo, useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {PARTS, keepoutWorld, legPositions, type Part} from '../circuit/parts';
import type {Wire} from '../circuit/solve';
import {SOCKET_Y} from './partKit';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {prefersReducedMotion} from '../motion';
import {occupancy, useStore} from '../store';
import {ix} from './ix';

const PLUG_H = 6.5;
const SEGMENTS = 48;
const RADIAL = 8;

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

export type Obstacle = {x0: number; x1: number; z0: number; z1: number; top: number};

/** parts a wire must clear: big bodies by their keepout, small parts by their legs */
export function obstacles(parts: Part[]): Obstacle[] {
  return parts.map((p) => {
    const k = keepoutWorld(p);
    if (k) return {...k, top: SOCKET_Y + k.top};
    const legs = legPositions(p.type, p.x, p.z, p.rot);
    const xs = legs.map((l) => l[0]);
    const zs = legs.map((l) => l[1]);
    return {x0: Math.min(...xs) - 2.6, x1: Math.max(...xs) + 2.6, z0: Math.min(...zs) - 2.6, z1: Math.max(...zs) + 2.6, top: SOCKET_Y + PARTS[p.type].height};
  });
}

const RADIUS = 0.62;
const CLEAR = 2.5; // air between a cable and the part under it
const APART = 2 * RADIUS + 0.6; // closest two cables may come
const SAMPLES = 32;

const arch = (a: THREE.Vector3, b: THREE.Vector3, h: number) =>
  new THREE.CubicBezierCurve3(a, new THREE.Vector3(a.x, h, a.z), new THREE.Vector3(b.x, h, b.z), b);

const inside = (o: Obstacle, x: number, z: number, m: number) => x > o.x0 - m && x < o.x1 + m && z > o.z0 - m && z < o.z1 + m;

/** an arch between two plugs that stays clear of every part on the way and of the cables
 *  already laid (`laid`, as sampled points): the whole cable is checked, not just its peak,
 *  and the arch rises until nothing is in the way */
export function wireCurve(a: THREE.Vector3, b: THREE.Vector3, seed = 0.5, obs: Obstacle[] = [], laid: THREE.Vector3[][] = []) {
  const top = Math.max(a.y, b.y);
  const peak = top + Math.min(28, 4 + a.distanceTo(b) * 0.2) + (seed - 0.5) * 4;
  // a cubic with both handles at height h peaks at 3/4 of the way from the ends to h
  let h = top + (peak - top) / 0.75;
  // parts the plugs stand next to can't be cleared at the plug itself: the cable rises out of it
  const over = obs.filter((o) => !inside(o, a.x, a.z, 0.5) && !inside(o, b.x, b.z, 0.5));
  const near = laid.filter((pts) => pts.some((p) => Math.abs(p.x - (a.x + b.x) / 2) <= Math.abs(a.x - b.x) / 2 + 30 && Math.abs(p.z - (a.z + b.z) / 2) <= Math.abs(a.z - b.z) / 2 + 30));
  let curve = arch(a, b, h);
  for (let tries = 0; tries < 30; tries++) {
    const pts = curve.getPoints(SAMPLES);
    const hitsPart = pts.some((p, i) => i > 0 && i < SAMPLES && over.some((o) => inside(o, p.x, p.z, RADIUS) && p.y < o.top + CLEAR));
    const hitsWire = !hitsPart && near.some((other) => pts.some((p, i) => i > 1 && i < SAMPLES - 1 && other.some((q) => p.distanceToSquared(q) < APART * APART)));
    if (!hitsPart && !hitsWire) break;
    h += hitsPart ? 4 : 2.5;
    curve = arch(a, b, h);
  }
  return curve;
}

const WireView = memo(function WireView({wire, curve}: {wire: Wire; curve: THREE.Curve<THREE.Vector3>}) {
  const selected = useStore((s) => s.selection?.kind === 'wire' && s.selection.id === wire.id);
  const a = SOCKET_BY_ID.get(wire.a)!;
  const b = SOCKET_BY_ID.get(wire.b)!;
  const geo = useMemo(() => new THREE.TubeGeometry(curve, SEGMENTS, RADIUS, RADIAL), [curve]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mesh = useRef<THREE.Mesh>(null);
  const grow = useRef(prefersReducedMotion() ? 1 : 0);
  useFrame((state, dt) => {
    if (grow.current >= 1 || !mesh.current) return;
    grow.current = Math.min(1, grow.current + dt / 0.28);
    const k = 1 - Math.pow(1 - grow.current, 3);
    geo.setDrawRange(0, Math.ceil(SEGMENTS * k) * RADIAL * 6);
    state.invalidate();
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const st = useStore.getState();
    if (e.button !== 0 || st.wiringFrom || st.placing) return;
    // a cable arching over a free hole must not steal the click meant for that hole
    if (st.hoverSocket && !occupancy(st.parts, st.wires).has(st.hoverSocket)) return;
    e.stopPropagation();
    useStore.setState({selection: {kind: 'wire', id: wire.id}});
  };
  const plug = (s: typeof a) => (
    <group position={[s.x, s.y, s.z]}>
      <mesh position-y={PLUG_H / 2 + 0.3}>
        <boxGeometry args={[2.5, PLUG_H, 2.5]} />
        <meshStandardMaterial color="#141416" roughness={0.6} />
      </mesh>
    </group>
  );
  return (
    <group
      onPointerDown={down}
      onPointerOver={(e) => {
        e.stopPropagation();
        ix.overInteractive = true;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        ix.overInteractive = false;
        document.body.style.cursor = '';
      }}
    >
      <mesh ref={mesh} geometry={geo} castShadow>
        <meshStandardMaterial color={wire.color} roughness={0.42} emissive={wire.color} emissiveIntensity={selected ? 0.55 : 0.04} />
      </mesh>
      {plug(a)}
      {plug(b)}
    </group>
  );
});

export function Wires() {
  const wires = useStore((s) => s.wires);
  const parts = useStore((s) => s.parts);
  // lay the cables in order, each one arching over the parts and the cables before it
  const curves = useMemo(() => {
    const obs = obstacles(parts);
    const laid: THREE.Vector3[][] = [];
    return wires.map((w) => {
      const a = SOCKET_BY_ID.get(w.a)!;
      const b = SOCKET_BY_ID.get(w.b)!;
      const c = wireCurve(new THREE.Vector3(a.x, a.y + PLUG_H, a.z), new THREE.Vector3(b.x, b.y + PLUG_H, b.z), hash(w.id), obs, laid);
      laid.push(c.getPoints(SAMPLES));
      return c;
    });
  }, [wires, parts]);
  return (
    <group>
      {wires.map((w, i) => (
        <WireView key={w.id} wire={w} curve={curves[i]} />
      ))}
    </group>
  );
}
