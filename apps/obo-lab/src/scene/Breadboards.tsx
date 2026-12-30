// Extra breadboards on the desk. Each is one box whose top is a painted texture of its holes,
// rail stripes, centre channel and labels, so even an 830-hole board costs a single draw call.
// While one is being placed or dragged, a see-through box shows where it would go.

import {useFrame} from '@react-three/fiber';
import {useMemo, useRef} from 'react';
import * as THREE from 'three';

import {RAILS, ROWS, rowModelY} from '../board/layout';
import {BOARD_H, BOARD_SPECS, colOffset, railOffset, type BoardSize, type Breadboard} from '../circuit/boards';
import {useStore} from '../store';
import {ix} from './ix';

const PX = 10; // texture pixels per mm
const topCache = new Map<BoardSize, THREE.Texture>();

function topTexture(size: BoardSize) {
  let t = topCache.get(size);
  if (t) return t;
  const s = BOARD_SPECS[size];
  const c = document.createElement('canvas');
  c.width = Math.round(s.w * PX);
  c.height = Math.round(s.d * PX);
  const g = c.getContext('2d')!;
  const u = (x: number) => (x + s.w / 2) * PX;
  const v = (z: number) => (z + s.d / 2) * PX;
  g.fillStyle = '#f3f3ef';
  g.fillRect(0, 0, c.width, c.height);
  // centre channel between rows e and f
  g.fillStyle = '#e2e2dc';
  g.fillRect(0, v(-0.9), c.width, 1.8 * PX);
  const hole = (x: number, z: number) => {
    g.fillStyle = '#2a2c30';
    g.fillRect(u(x) - 0.6 * PX, v(z) - 0.6 * PX, 1.2 * PX, 1.2 * PX);
  };
  for (let col = 1; col <= s.cols; col++) ROWS.forEach((_, r) => hole(colOffset(col, s.cols), -rowModelY(r)));
  g.font = `600 ${1.5 * PX}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#8a9099';
  for (let col = 1; col <= s.cols; col++)
    if (col === 1 || col % 5 === 0) {
      g.fillText(String(col), u(colOffset(col, s.cols)), v(-rowModelY(0)) - 2.2 * PX);
      g.fillText(String(col), u(colOffset(col, s.cols)), v(-rowModelY(9)) + 2.2 * PX);
    }
  ROWS.forEach((row, r) => {
    g.fillText(row, u(colOffset(1, s.cols)) - 2.4 * PX, v(-rowModelY(r)));
    g.fillText(row, u(colOffset(s.cols, s.cols)) + 2.4 * PX, v(-rowModelY(r)));
  });
  if (s.rail) {
    for (const rail of RAILS) {
      for (let n = 0; n < s.rail; n++) hole(railOffset(n, s.rail), -rail.y);
      // a red line beside + and a blue one beside −, each on the side away from its partner rail
      const pair = -Math.sign(rail.y) * 20.32;
      const lineZ = -rail.y + Math.sign(-rail.y - pair) * 1.6;
      g.strokeStyle = rail.sign === '+' ? '#e5322d' : '#2f7dff';
      g.lineWidth = 0.45 * PX;
      g.beginPath();
      g.moveTo(u(railOffset(0, s.rail)) - 2 * PX, v(lineZ));
      g.lineTo(u(railOffset(s.rail - 1, s.rail)) + 2 * PX, v(lineZ));
      g.stroke();
      g.fillStyle = rail.sign === '+' ? '#e5322d' : '#2f7dff';
      g.font = `800 ${2 * PX}px system-ui, sans-serif`;
      g.fillText(rail.sign === '+' ? '+' : '−', u(railOffset(0, s.rail)) - 3.4 * PX, v(-rail.y));
    }
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  topCache.set(size, t);
  return t;
}

const side = new THREE.MeshStandardMaterial({color: '#e9e9e4', roughness: 0.7});

/** a soft shadow under a board standing on the desk: a blurred rounded rectangle */
let shadowTex: THREE.Texture | null = null;
function deskShadow() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(10px)';
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillRect(22, 22, 84, 84);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

function BoardBody({b}: {b: Breadboard}) {
  const s = BOARD_SPECS[b.size];
  const selected = useStore((st) => st.selection?.kind === 'board' && st.selection.id === b.id);
  const mats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({map: topTexture(b.size), roughness: 0.75});
    return [side, side, top, side, side, side];
  }, [b.size]);
  return (
    <group position={[b.x, 0, b.z]}>
      <mesh position-y={0.03} rotation-x={-Math.PI / 2} renderOrder={-1}>
        <planeGeometry args={[s.w * 1.5, s.d * 1.55]} />
        <meshBasicMaterial map={deskShadow()} transparent depthWrite={false} opacity={0.6} />
      </mesh>
      <mesh position-y={BOARD_H / 2} material={mats} castShadow receiveShadow>
        <boxGeometry args={[s.w, BOARD_H, s.d]} />
      </mesh>
      {selected && (
        <mesh position-y={0.05} rotation-x={-Math.PI / 2} renderOrder={1}>
          <planeGeometry args={[s.w + 4, s.d + 4]} />
          <meshBasicMaterial color="#219cbc" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/** where a breadboard being placed or dragged would land */
function BoardGhost() {
  const placing = useStore((s) => s.placingBoard);
  const g = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const box = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const gh = ix.boardGhost;
    if (!g.current) return;
    g.current.visible = !!gh?.visible;
    if (!gh) return;
    const s = BOARD_SPECS[gh.size];
    g.current.position.set(gh.x, BOARD_H / 2 + 0.6, gh.z);
    box.current?.scale.set(s.w, BOARD_H, s.d);
    mat.current?.color.set(gh.ok ? '#219cbc' : '#ff453a');
    state.invalidate();
  });
  if (!placing && !ix.boardDrag) return <group ref={g} visible={false} />;
  return (
    <group ref={g} visible={false}>
      <mesh ref={box}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial ref={mat} transparent opacity={0.32} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function Breadboards() {
  const boards = useStore((s) => s.boards);
  useStore((s) => s.placingBoard); // re-render the ghost when placing starts
  return (
    <group>
      {boards.map((b) => (
        <BoardBody key={b.id} b={b} />
      ))}
      <BoardGhost />
    </group>
  );
}

