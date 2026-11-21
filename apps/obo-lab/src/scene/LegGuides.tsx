// Where a part's legs are, once its body hides them: pointing at (or selecting) a part rings the
// hole under each leg and lights every hole joined to it in that leg's colour, so a student can
// see which free holes to plug a wire into. ui/LegLabels names each leg just in front of it.

import {useFrame} from '@react-three/fiber';
import {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {legLabel, legSockets, PARTS, type Part} from '../circuit/parts';
import {SOCKETS, type Socket} from '../circuit/sockets';
import {useStore} from '../store';
import {ix} from './ix';

const SIGNAL = ['#ff9f0a', '#30d158', '#bf5af2', '#0a84ff', '#64d2ff'];
export const SIGN_COLOR = {'+': '#ff453a', '-': '#5b6876'} as const;

export type Guide = {leg: string; text: string; color: string; socket: Socket; strip: Socket[]; end: Socket};

/** each leg's hole, the holes joined to it (a breadboard column, or the nearest stretch of a
 *  rail) and the strip's far end, where its label goes */
export function legGuides(part: Part): Guide[] {
  const socks = legSockets(part);
  let n = 0;
  return PARTS[part.type].legs.flatMap((l, i) => {
    const s = socks[i];
    if (!s) return [];
    const {text, sign} = legLabel(part.type, l.name);
    const color = sign ? SIGN_COLOR[sign] : SIGNAL[n++ % SIGNAL.length];
    let strip = s.kind === 'header' ? [] : SOCKETS.filter((q) => q.bus === s.bus && q.id !== s.id);
    if (s.kind === 'rail') strip = strip.sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x)).slice(0, 6);
    const end = strip.reduce((far, q) => (Math.hypot(q.x - s.x, q.z - s.z) > Math.hypot(far.x - s.x, far.z - s.z) ? q : far), s);
    return [{leg: l.name, text, color, socket: s, strip, end}];
  });
}

/** the part whose legs to show: the one under the pointer, else the selected one */
export function useFocusPart() {
  return useStore((s) => {
    if (s.placing) return undefined;
    const id = s.hoverPart ?? (s.selection?.kind === 'part' ? s.selection.id : null);
    return id ? s.parts.find((p) => p.id === id) : undefined;
  });
}

const MAX = 64;

export function LegGuides() {
  const part = useFocusPart();
  const guides = useMemo(() => (part ? legGuides(part) : []), [part]);
  const holes = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const h = holes.current;
    const r = rings.current;
    if (!h || !r) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    let i = 0;
    guides.forEach((g, k) => {
      c.set(g.color);
      o.rotation.set(-Math.PI / 2, 0, 0);
      o.position.set(g.socket.x, g.socket.y + 0.1, g.socket.z);
      o.updateMatrix();
      r.setMatrixAt(k, o.matrix);
      r.setColorAt(k, c);
      for (const s of g.strip) {
        if (i >= MAX) break;
        o.position.set(s.x, s.y + 0.08, s.z);
        o.updateMatrix();
        h.setMatrixAt(i, o.matrix);
        h.setColorAt(i++, c);
      }
    });
    h.count = i;
    r.count = guides.length;
    for (const m of [h, r]) {
      m.instanceMatrix.needsUpdate = true;
      if (!m.instanceColor) continue;
      m.instanceColor.needsUpdate = true;
      // the colour attribute appears on first use: recompile so the shader reads it
      if (!m.userData.coloured) {
        m.userData.coloured = true;
        (m.material as THREE.Material).needsUpdate = true;
      }
    }
  }, [guides]);

  // hidden while a part is being dragged: its legs are on their way somewhere else
  useFrame(() => {
    const show = guides.length > 0 && !ix.drag;
    if (holes.current) holes.current.visible = show;
    if (rings.current) rings.current.visible = show;
  });

  return (
    <group>
      <instancedMesh ref={holes} args={[undefined, undefined, MAX]} frustumCulled={false} renderOrder={20}>
        <planeGeometry args={[1.9, 1.9]} />
        <meshBasicMaterial transparent opacity={0.8} depthWrite={false} depthTest={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rings} args={[undefined, undefined, 8]} frustumCulled={false} renderOrder={21}>
        <ringGeometry args={[1.05, 1.65, 28]} />
        <meshBasicMaterial transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
