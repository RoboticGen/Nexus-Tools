// The open 2×18650 holder beside the board with its two cells, the red and black lead, and the
// JST-XH plug sitting in the board's BAT connector.

import {useMemo} from 'react';
import * as THREE from 'three';

import {BAT, TOP} from '../board/layout';
import {actions, useStore} from '../store';

import type {ThreeEvent} from '@react-three/fiber';

// a common 2×18650 holder is about 77 × 41 × 20 mm; 18650 = 18 mm across, 65 mm long
const BOX = {w: 41, d: 77, h: 20};
const WALL = 1.2;
const FLOOR = 2;
const CELL = {r: 9, len: 65};
/** x of each cell's axis */
const LANE = WALL / 2 + CELL.r + 0.3;
// lies to the right of the board with its terminal end facing BAT, a 15 mm gap from the board edge
const CX = 50 + 15 + BOX.d / 2;
const TURN = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);
const PLUG = {w: 5.9, d: 4.6, h: 7, y: TOP + 4};
// XH pins are 2.5 mm apart along x; pin 1 (GND) is the left one
const PIN = 1.25;

export function BatteryPack() {
  const battery = useStore((s) => s.battery);
  const selected = useStore((s) => s.selection?.kind === 'battery');
  // series pack: the cells lie head to tail, so both terminals are soldered at the end facing BAT
  const leads = useMemo(
    () =>
      [-1, 1].map((side) => {
        const from = new THREE.Vector3(side * LANE, FLOOR + 2.5, -(BOX.d / 2 + 2.4)).applyAxisAngle(UP, TURN).add(new THREE.Vector3(CX, 0, BAT.cz));
        const to = new THREE.Vector3(BAT.cx + side * PIN, PLUG.y + PLUG.h, BAT.cz);
        const curve = new THREE.CubicBezierCurve3(from, from.clone().add(new THREE.Vector3(-12, 0, 0)), to.clone().add(new THREE.Vector3(0, 14, 0)), to);
        return new THREE.TubeGeometry(curve, 40, 0.55, 8);
      }),
    [],
  );
  if (!battery) return null;

  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    actions.plugBattery();
  };
  const plastic = <meshStandardMaterial color="#1b1c1f" roughness={0.7} />;
  const steel = <meshStandardMaterial color="#c9ced6" metalness={0.85} roughness={0.3} />;
  const sideX = BOX.w / 2 - WALL / 2;
  const endZ = BOX.d / 2 - WALL * 0.75;
  return (
    <group
      onClick={select}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <group position={[CX, 0, BAT.cz]} rotation-y={TURN}>
        <mesh position-y={FLOOR / 2}>
          <boxGeometry args={[BOX.w, FLOOR, BOX.d]} />
          {plastic}
        </mesh>
        {[-1, 1].map((sz) => (
          <mesh key={`end${sz}`} position={[0, BOX.h / 2, sz * endZ]}>
            <boxGeometry args={[BOX.w, BOX.h, WALL * 1.5]} />
            {plastic}
          </mesh>
        ))}
        {[-1, 1].map((sx) => (
          <mesh key={`side${sx}`} position={[sx * sideX, 6, 0]}>
            <boxGeometry args={[WALL, 12, BOX.d]} />
            {plastic}
          </mesh>
        ))}
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`post${sx}${sz}`} position={[sx * sideX, BOX.h / 2, sz * (BOX.d / 2 - 6.5)]}>
              <boxGeometry args={[WALL, BOX.h, 13]} />
              {plastic}
            </mesh>
          )),
        )}
        <mesh position-y={6.5}>
          <boxGeometry args={[WALL, 13, BOX.d - 4]} />
          {plastic}
        </mesh>
        {[-1, 1].flatMap((lane) =>
          [-1, 1].map((sz) => {
            const z = sz * (endZ - WALL * 0.75 - 0.4);
            return (
              <group key={`tab${lane}${sz}`} position={[lane * LANE, 0, z]}>
                <mesh position-y={FLOOR + 5}>
                  <boxGeometry args={[7, 10, 0.5]} />
                  {steel}
                </mesh>
                <mesh position={[0, FLOOR + 10, -sz * 1.2]} rotation-z={Math.PI / 2}>
                  <cylinderGeometry args={[1.4, 1.4, 7, 16]} />
                  {steel}
                </mesh>
              </group>
            );
          }),
        )}
        {[-1, 1].map((lane) => {
          const plus = lane < 0 ? 1 : -1;
          return (
            <group key={`cell${lane}`} position={[lane * LANE, FLOOR + CELL.r + 0.5, 0]} rotation-x={Math.PI / 2}>
              <mesh>
                <cylinderGeometry args={[CELL.r, CELL.r, CELL.len, 32]} />
                <meshStandardMaterial color="#2f6fd1" roughness={0.35} />
              </mesh>
              <mesh position-y={plus * (CELL.len / 2 + 0.6)}>
                <cylinderGeometry args={[3.2, 3.2, 1.2, 20]} />
                {steel}
              </mesh>
              <mesh position-y={-plus * (CELL.len / 2 + 0.1)}>
                <cylinderGeometry args={[8, 8, 0.3, 32]} />
                {steel}
              </mesh>
            </group>
          );
        })}
        {[-1, 1].map((lane) => (
          <mesh key={`solder${lane}`} position={[lane * LANE, FLOOR + 2.5, -(BOX.d / 2 + 1.2)]}>
            <boxGeometry args={[2.4, 3.5, 2.4]} />
            {steel}
          </mesh>
        ))}
        <mesh position-y={0.05} rotation-x={-Math.PI / 2} visible={selected}>
          <planeGeometry args={[BOX.w + 6, BOX.d + 6]} />
          <meshBasicMaterial color="#219cbc" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      </group>
      {leads.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial color={i ? '#e5322b' : '#1c1c1e'} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[BAT.cx, PLUG.y + PLUG.h / 2, BAT.cz]}>
        <boxGeometry args={[PLUG.w, PLUG.h, PLUG.d]} />
        <meshStandardMaterial color="#f1efe8" roughness={0.55} />
      </mesh>
    </group>
  );
}
