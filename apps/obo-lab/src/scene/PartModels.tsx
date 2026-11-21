// Realistic part models. Buzzer, 12 mm button, LDR and pin headers are KiCad 10 library STEP
// models and the HC-SR04 is RoboticGen/obo-pcbs' own model (all in public/models/parts.glb,
// built by tools/build_parts_model.py). The kit's knob and PIR modules and the SG90 servo are
// modelled here to match the OBO PLAY kit photos. Local frame: leg 0 at the origin, legs along
// +x, y up from the breadboard surface, +z toward the student.

import {useGLTF} from '@react-three/drei';
import {useFrame, type ThreeEvent} from '@react-three/fiber';
import {useEffect, useMemo, useRef, type ReactNode} from 'react';
import * as THREE from 'three';
import {BB, BB_TOP, BOARD, P, TOP} from '../board/layout';
import {keepoutWorld, legPositions, type Part, type PartProps, type PartType} from '../circuit/parts';
import {SOCKET_BY_ID, socketAt} from '../circuit/sockets';
import {boardRect} from '../circuit/boards';
import {Spring} from '../motion';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';
import {ix} from './ix';
import {Leg, PolarityBadges, SOCKET_Y} from './partKit';
import {PLUG_H, obstacles} from './wireRoute';
import {resistorBands} from './textures';

export const PARTS_MODEL = '/models/parts.glb';
const BOARD_TOP = 1.595; // kicad-cli puts components on a 1.6 mm board

type ModelName = 'BUZZER' | 'LDR' | 'HDR3' | 'HDR4' | 'SOCK3' | 'ULTRASONIC';

/** one part from parts.glb, in mm; `rot` turns it about y, `at` moves it. Models are centred on
 *  their own bounding box (the 3-pin headers on their middle pin), not on pin 1 */
function Model({name, rot = 0, at = [0, 0, 0], kicad = true}: {name: ModelName; rot?: number; at?: [number, number, number]; kicad?: boolean}) {
  const {scene} = useGLTF(PARTS_MODEL, false, true);
  const obj = useMemo(() => {
    const src = scene.getObjectByName(name);
    if (!src) return null;
    const o = src.clone();
    o.position.set(0, 0, 0);
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
    return o;
  }, [scene, name]);
  if (!obj) return null;
  return (
    <group position={[at[0], at[1] - (kicad ? BOARD_TOP : 0), at[2]]} rotation-y={(rot * Math.PI) / 180}>
      <group scale={1000}>
        <primitive object={obj} />
      </group>
    </group>
  );
}

useGLTF.preload(PARTS_MODEL, false, true);

// ---------------------------------------------------------------------------------- canvas textures

const texCache = new Map<string, THREE.Texture>();
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

const FONT = '"Public Sans Variable", system-ui, sans-serif';

/** blue module PCB with silkscreen pin labels, mounting holes and a few traces */
function moduleTex(key: string, labels: string[], title: string) {
  return canvasTex(`mod-${key}`, 480, 576, (g) => {
    const S = 24; // px per mm, board 20 x 24 mm
    g.fillStyle = '#1b4fa8';
    g.fillRect(0, 0, 480, 576);
    g.strokeStyle = '#2a64c4';
    g.lineWidth = 0.5 * S;
    g.lineCap = 'round';
    for (const [x1, y1, x2, y2] of [
      [4.5, 22, 4.5, 15],
      [10, 22, 10, 12],
      [15.5, 22, 15.5, 15],
      [4.5, 15, 7, 12],
    ])
      g.beginPath(), g.moveTo(x1 * S, y1 * S), g.lineTo(x2 * S, y2 * S), g.stroke();
    for (const [x, y] of [
      [2.2, 2.2],
      [17.8, 2.2],
      [2.2, 21.8],
      [17.8, 21.8],
    ]) {
      g.fillStyle = '#d9b75c';
      g.beginPath();
      g.arc(x * S, y * S, 1.6 * S, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#10141a';
      g.beginPath();
      g.arc(x * S, y * S, 1.0 * S, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f2f5fa';
    g.font = `800 ${1.5 * S}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    labels.forEach((l, i) => g.fillText(l, (7.46 + i * 2.54) * S, 20.6 * S));
    g.strokeStyle = '#f2f5fa';
    g.lineWidth = 0.18 * S;
    g.strokeRect(5.9 * S, 21.6 * S, 8.2 * S, 1.8 * S);
    g.font = `700 ${1.1 * S}px ${FONT}`;
    g.fillText(title, 10 * S, 1.6 * S);
  });
}

function fresnelTex() {
  return canvasTex('fresnel', 256, 256, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    const r = 14;
    for (let row = 0; row < 14; row++) {
      for (let col = 0; col < 12; col++) {
        const x = col * r * 1.5 + 8;
        const y = row * r * Math.sqrt(3) + (col % 2 ? (r * Math.sqrt(3)) / 2 : 0);
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, '#d0d0d0');
        grad.addColorStop(0.85, '#7a7a7a');
        grad.addColorStop(1, '#505050');
        g.fillStyle = grad;
        g.beginPath();
        for (let k = 0; k < 6; k++) g.lineTo(x + r * Math.cos((k * Math.PI) / 3), y + r * Math.sin((k * Math.PI) / 3));
        g.fill();
      }
    }
  });
}

function servoLabel() {
  return canvasTex('sg90', 512, 256, (g) => {
    g.fillStyle = '#e9eef6';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#1b4fa8';
    g.fillRect(0, 0, 512, 70);
    g.fillStyle = '#ffffff';
    g.font = `800 50px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('Tower Pro', 256, 52);
    g.fillStyle = '#16202c';
    g.font = `900 92px ${FONT}`;
    g.fillText('SG90', 256, 162);
    g.font = `700 38px ${FONT}`;
    g.fillText('MICRO SERVO 9g', 256, 222);
  });
}

// ---------------------------------------------------------------------------------- resistor

/** 1/4 W carbon film resistor: lathe-turned body with bulged end caps, colour bands for its value */
export function Resistor({props}: {props: PartProps}) {
  const L = 4 * P;
  const y = 2.6;
  const body = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    const len = 6.3;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = (t - 0.5) * len;
      const end = Math.max(0, 1 - Math.min(t, 1 - t) / 0.22);
      const r = 1.05 + 0.2 * Math.sin(Math.min(1, end * 1.6) * Math.PI) * (end > 0 ? 1 : 0);
      const cap = t < 0.04 || t > 0.96 ? Math.sin((Math.min(t, 1 - t) / 0.04) * (Math.PI / 2)) : 1;
      pts.push(new THREE.Vector2(Math.max(0.3, r * cap), x));
    }
    return new THREE.LatheGeometry(pts, 36);
  }, []);
  const bands = resistorBands(props.ohms ?? 220);
  const lead = useMemo(() => {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    const r = 0.9;
    const pts = [
      new THREE.Vector3(0, -1.2, 0),
      new THREE.Vector3(0, y - r, 0),
      new THREE.Vector3(0, y, 0),
      new THREE.Vector3(r, y, 0),
      new THREE.Vector3(L / 2 - 3.2, y, 0),
    ];
    curve.add(new THREE.LineCurve3(pts[0], pts[1]));
    curve.add(new THREE.QuadraticBezierCurve3(pts[1], pts[2], pts[3]));
    curve.add(new THREE.LineCurve3(pts[3], pts[4]));
    return new THREE.TubeGeometry(curve, 24, 0.27, 8);
  }, [L]);
  return (
    <group>
      <mesh geometry={lead}>
        <meshStandardMaterial color="#cfd3d8" metalness={0.9} roughness={0.28} />
      </mesh>
      <mesh geometry={lead} position-x={L} scale-x={-1}>
        <meshStandardMaterial color="#cfd3d8" metalness={0.9} roughness={0.28} side={THREE.DoubleSide} />
      </mesh>
      <group position={[L / 2, y, 0]} rotation-z={Math.PI / 2}>
        <mesh geometry={body} castShadow>
          <meshStandardMaterial color="#dcc196" roughness={0.55} />
        </mesh>
        {bands.map((c, i) => (
          <mesh key={i} position-y={-1.75 + i * 0.95 + (i === 3 ? 0.75 : 0)}>
            <cylinderGeometry args={[1.08, 1.08, 0.48, 32, 1, true]} />
            <meshStandardMaterial color={c} roughness={0.45} metalness={i === 3 ? 0.65 : 0} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------- knob module

function knurlShape(r: number, teeth: number) {
  const s = new THREE.Shape();
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r : r * 0.965;
    if (i === 0) s.moveTo(rr * Math.cos(a), rr * Math.sin(a));
    else s.lineTo(rr * Math.cos(a), rr * Math.sin(a));
  }
  return s;
}

/** the kit's rotary knob module: blue 20 x 24 mm board on a 3-pin header (GND SIG VCC) */
export function KnobModule({id, props}: {id?: string; props: PartProps}) {
  const knob = useRef<THREE.Group>(null);
  const angle = useRef(new Spring(0, 0, 'snappy'));
  const pos = props.pos ?? 0.5;
  const tex = moduleTex('knob', ['GND', 'SIG', 'VCC'], 'ROTARY');
  const knurl = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(knurlShape(7.2, 36), {depth: 5.2, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 3, curveSegments: 2});
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useFrame((state, dt) => {
    angle.current.target = (pos - 0.5) * Math.PI * 1.6;
    const a = angle.current.step(dt);
    if (knob.current) knob.current.rotation.y = -a;
    if (!angle.current.settled) state.invalidate();
  });
  const grab = (e: ThreeEvent<PointerEvent>) => {
    if (!id) return;
    e.stopPropagation();
    const start = {x: e.clientX, y: e.clientY, pos};
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - start.x - (ev.clientY - start.y)) / 160;
      actions.setProps(id, {pos: Math.min(1, Math.max(0, start.pos + d))}, false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const wheel = (e: ThreeEvent<WheelEvent>) => {
    if (!id) return;
    e.stopPropagation();
    actions.setProps(id, {pos: Math.min(1, Math.max(0, pos - Math.sign(e.deltaY) * 0.04))}, false);
  };
  const pcbY = 2.54;
  return (
    <group>
      <Model name="HDR3" rot={90} at={[P, 0, 0]} />
      <group position={[P, pcbY, -10.73]}>
        <mesh position-y={0.8} castShadow receiveShadow>
          <boxGeometry args={[20, 1.6, 24]} />
          <meshStandardMaterial attach="material-0" color="#173f8a" />
          <meshStandardMaterial attach="material-1" color="#173f8a" />
          <meshStandardMaterial attach="material-2" map={tex} roughness={0.42} />
          <meshStandardMaterial attach="material-3" color="#173f8a" />
          <meshStandardMaterial attach="material-4" color="#c9c39a" />
          <meshStandardMaterial attach="material-5" color="#c9c39a" />
        </mesh>
        {/* pot body, bushing and knurled knob */}
        <mesh position={[0, 1.6 + 3, -1.5]} castShadow>
          <boxGeometry args={[11.5, 6, 12]} />
          <meshStandardMaterial color="#202226" roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.6 + 6.8, -1.5]}>
          <cylinderGeometry args={[3.4, 3.4, 1.6, 28]} />
          <meshStandardMaterial color="#b9bec6" metalness={0.85} roughness={0.3} />
        </mesh>
        <group ref={knob} position={[0, 1.6 + 7.6, -1.5]}>
          <mesh geometry={knurl} castShadow onPointerDown={grab} onWheel={wheel} onPointerOver={() => (document.body.style.cursor = 'ew-resize')} onPointerOut={() => (document.body.style.cursor = '')}>
            <meshStandardMaterial color="#f1efe9" roughness={0.45} />
          </mesh>
          <mesh position={[0, 5.75, -3.3]}>
            <boxGeometry args={[0.7, 0.2, 5]} />
            <meshStandardMaterial color="#1f2226" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------- PIR module

/** the kit's PIR motion module: blue board with a Fresnel dome, pins − D + */
export function PirModule({id, props}: {id?: string; props: PartProps}) {
  const tex = moduleTex('pir', ['−', 'D', '+'], 'PIR MOTION');
  const fres = fresnelTex();
  const waves = useRef<THREE.Group>(null);
  const domeMat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((state) => {
    const on = !!props.motion && (out.result?.volts(`${id}:OUT`) ?? 0) > 1.5;
    if (waves.current) {
      waves.current.visible = on;
      if (on) {
        const t = state.clock.elapsedTime;
        waves.current.children.forEach((w, i) => {
          const k = ((t * 0.8 + i / 3) % 1 + 1) % 1;
          w.scale.setScalar(1 + k * 1.6);
          ((w as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
        });
        state.invalidate();
      }
    }
    if (domeMat.current) domeMat.current.emissiveIntensity = on ? 0.18 : 0;
  });
  return (
    <group>
      <Model name="HDR3" rot={90} at={[P, 0, 0]} />
      <group position={[P, 2.54, -10.73]}>
        <mesh position-y={0.8} castShadow receiveShadow scale={[1.2, 1, 1]}>
          <boxGeometry args={[20, 1.6, 24]} />
          <meshStandardMaterial attach="material-0" color="#173f8a" />
          <meshStandardMaterial attach="material-1" color="#173f8a" />
          <meshStandardMaterial attach="material-2" map={tex} roughness={0.42} />
          <meshStandardMaterial attach="material-3" color="#173f8a" />
          <meshStandardMaterial attach="material-4" color="#c9c39a" />
          <meshStandardMaterial attach="material-5" color="#c9c39a" />
        </mesh>
        <mesh position={[0, 2.6, -1.6]} castShadow>
          <boxGeometry args={[21, 2, 19]} />
          <meshStandardMaterial color="#f4f4f1" roughness={0.6} />
        </mesh>
        <mesh position={[0, 3.6, -1.6]} castShadow>
          <sphereGeometry args={[9.2, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial ref={domeMat} color="#fbfbf8" roughness={0.38} bumpMap={fres} bumpScale={0.6} emissive="#219cbc" emissiveIntensity={0} transparent opacity={0.97} />
        </mesh>
        <group ref={waves} position={[0, 13.5, -1.6]} visible={false}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation-x={-Math.PI / 2}>
              <ringGeometry args={[6, 6.7, 48]} />
              <meshBasicMaterial color="#fdb713" transparent opacity={0} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------- buzzer, LDR

export function Buzzer({id}: {id?: string}) {
  const body = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!id || !body.current) return;
    const f = out.buzzers[id] ?? 0;
    const t = state.clock.elapsedTime;
    body.current.position.y = f ? Math.sin(t * 90) * 0.05 : 0;
    if (rings.current) {
      rings.current.visible = f > 0;
      rings.current.children.forEach((r, i) => {
        const k = ((t * 1.4 + i / 3) % 1 + 1) % 1;
        r.scale.setScalar(1 + k * 2.2);
        ((r as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
      });
    }
    if (f) state.invalidate();
  });
  return (
    <group>
      <PolarityBadges plus={0} minus={3 * P} />
      <group ref={body}>
        <Model name="BUZZER" />
      </group>
      <group ref={rings} position={[3.8, 10, 0]} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[4, 4.5, 40]} />
            <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function Ldr() {
  return (
    <group>
      <Model name="LDR" />
    </group>
  );
}

// ---------------------------------------------------------------------------------- solar cell

function solarTex() {
  return canvasTex('solar', 360, 260, (g) => {
    g.fillStyle = '#e9edf2';
    g.fillRect(0, 0, 360, 260);
    g.fillStyle = '#16243f';
    g.fillRect(10, 10, 340, 240);
    // 4 x 3 cells with thin silver fingers and two busbars each
    const cw = 340 / 4;
    const ch = 240 / 3;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const x = 10 + i * cw;
        const y = 10 + j * ch;
        g.fillStyle = j % 2 === i % 2 ? '#1d3a6b' : '#1a3463';
        g.fillRect(x + 3, y + 3, cw - 6, ch - 6);
        g.fillStyle = 'rgba(210,220,235,0.35)';
        for (let k = 1; k < 8; k++) g.fillRect(x + 3, y + 3 + (k * (ch - 6)) / 8, cw - 6, 1);
        g.fillStyle = 'rgba(225,232,242,0.9)';
        g.fillRect(x + cw * 0.3, y + 3, 3, ch - 6);
        g.fillRect(x + cw * 0.7, y + 3, 3, ch - 6);
      }
  });
}

const SOLAR_PLUG_TOP = 7;

/** the solar cell's lead ends in a 2-pin connector on the breadboard; the panel lies on the desk */
export function SolarPlug() {
  return (
    <group>
      <PolarityBadges plus={0} minus={P} />
      <Leg x={0} z={0} top={1.5} />
      <Leg x={P} z={0} top={1.5} />
      <mesh position={[P / 2, SOLAR_PLUG_TOP / 2 + 0.5, 0]} castShadow>
        <boxGeometry args={[5.1, SOLAR_PLUG_TOP - 1, 2.5]} />
        <meshStandardMaterial color="#1b1b1d" roughness={0.7} />
      </mesh>
    </group>
  );
}

const SOLAR_HALF = 13;
const SOLAR_LEAD = ['#d8322b', '#222428'];

/** the panel on the desk in front of the breadboard, its lead running back to the plug */
export function SolarBody({part}: {part: Part}) {
  const tex = solarTex();
  const body = deskBodyAt(part);
  const cable = useDeskLead(part, body, SOLAR_LEAD, SOLAR_PLUG_TOP, body.z - SOLAR_HALF, 1.4);
  return (
    <DeskGroup id={part.id}>
      {cable}
      <group position={[body.x, 0, body.z]}>
        <mesh position-y={0.04} rotation-x={-Math.PI / 2} renderOrder={-1}>
          <planeGeometry args={[52, 40]} />
          <meshBasicMaterial map={deskShadow()} transparent depthWrite={false} opacity={0.6} />
        </mesh>
        <mesh position-y={1.2} castShadow receiveShadow>
          <boxGeometry args={[36, 2, SOLAR_HALF * 2]} />
          <meshStandardMaterial attach="material-0" color="#c9ced6" />
          <meshStandardMaterial attach="material-1" color="#c9ced6" />
          <meshStandardMaterial attach="material-2" map={tex} roughness={0.25} metalness={0.2} />
          <meshStandardMaterial attach="material-3" color="#2a2d33" />
          <meshStandardMaterial attach="material-4" color="#c9ced6" />
          <meshStandardMaterial attach="material-5" color="#c9ced6" />
        </mesh>
      </group>
    </DeskGroup>
  );
}

// ---------------------------------------------------------------------------------- HC-SR04

export function Ultrasonic({id}: {id?: string}) {
  const waves = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!waves.current || !id) return;
    const echo = out.result?.echoUs.some((v) => v > 0) ?? false;
    waves.current.visible = echo;
    if (!echo) return;
    const t = state.clock.elapsedTime;
    waves.current.children.forEach((w, i) => {
      const k = ((t * 0.9 + i / 3) % 1 + 1) % 1;
      w.position.z = 18 + k * 30;
      w.scale.setScalar(1 + k * 1.5);
      ((w as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.5;
    });
    state.invalidate();
  });
  return (
    <group>
      {/* obo-pcbs HC-SR04, transducers turned to face the student: the model is centred on its
          bounding box, so lift it until the board's bottom edge rests on the breadboard and move
          it back until its header pins (8.6 mm behind centre) are in leg 0's row */}
      <Model name="ULTRASONIC" kicad={false} rot={180} at={[1.5 * P, 7.2, 8.6]} />
      <group ref={waves} position={[1.5 * P + 13, 10.2, 0]} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <ringGeometry args={[6, 6.6, 40, 1, Math.PI * 0.15, Math.PI * 0.7]} />
            <meshBasicMaterial color="#219cbc" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------------- SG90 servo

/** "GND 5V SIG" in the servo wires' colours, for the front of its connector */
function plugTex() {
  return canvasTex('servo-plug', 296, 88, (g) => {
    g.fillStyle = 'rgba(28, 32, 38, 0.86)';
    g.beginPath();
    g.roundRect(2, 6, 292, 76, 30);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 30px ${FONT}`;
    (
      [
        ['GND', '#c08a5c'],
        ['5V', '#ff5a52'],
        ['SIG', '#ffb04a'],
      ] as const
    ).forEach(([t, c], i) => {
      g.fillStyle = c;
      g.fillText(t, 49 + i * 99, 46);
    });
  });
}

/** height of the top of the servo's connector above the breadboard (SOCK3 is 11.6 mm tall,
 *  centred 2.54 mm up, less the KiCad board thickness) */
const PLUG_TOP = 2.54 - BOARD_TOP + 5.8;

/** the servo's plug on the breadboard: a 3-pin male header with the servo's female connector on top */
export function ServoPlug() {
  return (
    <group>
      <Model name="HDR3" rot={90} at={[P, 0, 0]} />
      <Model name="SOCK3" rot={90} at={[P, 2.54, 0]} />
      {/* which wire is which, on the breadboard just in front of the connector, under the lead
          as it arches up out of the top: brown GND, red 5 V, orange signal */}
      <mesh position={[P, 0.07, 3.1]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <planeGeometry args={[7.6, 2.3]} />
        <meshBasicMaterial map={plugTex()} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** where a servo's body sits: on the table off the board's front-right corner, clear of the
 *  breadboard and of the code panel's side of the view */
/** the case's half length; it stands end-on with its lead socket facing the breadboard */
export const SERVO_HALF = 11.4;
const SERVO_LEAD = ['#6b3f22', '#e03131', '#f08c00'];
const SERVO_GAP = 4.8; // from the breadboard's front edge to the case: room for the lead's bend, ears clear of the edge

/** parts whose body stands on the desk in front of the breadboard, joined to a plug in it by a
 *  short lead: half its depth and width, and the gap left for the lead's bend */
export const DESK_BODY: Partial<Record<PartType, {half: number; width: number; gap: number}>> = {
  servo: {half: SERVO_HALF, width: 7, gap: SERVO_GAP},
  solar: {half: SOLAR_HALF, width: 18, gap: 3},
};

/** where such a body stands: on the desk against the breadboard's front edge, in line with its
 *  plug if there's room, so the lead goes straight over the edge; otherwise the nearest free spot
 *  along the edge */
export function deskBodyAt(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'> & {id?: string}): THREE.Vector3 {
  const legs = legPositions(p.type, p.x, p.z, p.rot);
  const plugX = legs.reduce((s, l) => s + l[0], 0) / legs.length;
  const {edge, x0, x1} = frontOf(p);
  const d = DESK_BODY[p.type]!;
  const z = edge + d.gap + d.half;
  // the body (and a servo's ears) on the desk, if it stood at x
  const footprint = (x: number, q = d) => ({x0: x - q.width - 0.5, x1: x + q.width + 0.5, z0: edge, z1: edge + q.gap + 2 * q.half + 3});
  const hit = (a: ReturnType<typeof footprint>, b: {x0: number; x1: number; z0: number; z1: number}) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  // what already stands past the edge: parts hanging over it (an ultrasonic's transducers) and the
  // desk bodies placed before this one
  const parts = useStore.getState().parts;
  const me = parts.findIndex((q) => q.id === p.id);
  const taken = parts.flatMap((q, i) => {
    if (q.id === p.id) return [];
    if (q.type in DESK_BODY) return me >= 0 && i < me ? [footprint(deskBodyAt(q).x, DESK_BODY[q.type]!)] : [];
    const k = keepoutWorld(q);
    return k && k.z1 > edge ? [k] : [];
  });
  for (const dx of [0, 9, -9, 18, -18, 27, -27, 36, -36, 45, -45, 54, -54]) {
    const x = Math.min(x1, Math.max(x0, plugX + dx));
    if (!taken.some((t) => hit(footprint(x), t))) return new THREE.Vector3(x, -SOCKET_Y, z);
  }
  return new THREE.Vector3(Math.min(x1, Math.max(x0, plugX)), -SOCKET_Y, z);
}

/** the front edge (z) and usable width of the breadboard a part is plugged into: the OBO PLAY's
 *  own, or an extra one on the desk */
function frontOf(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>) {
  const legs = legPositions(p.type, p.x, p.z, p.rot);
  const board = socketAt(legs[0][0], legs[0][1], 0.6)?.board;
  const b = board ? useStore.getState().boards.find((q) => q.id === board) : undefined;
  if (b) {
    const r = boardRect(b);
    return {edge: r.z1, x0: r.x0 + 8, x1: r.x1 - 8};
  }
  return {edge: BB.cz + BB.d / 2, x0: -40, x1: 40};
}

/** a soft dark blob under things that stand on the desk, so they sit on it instead of floating */
function deskShadow() {
  return canvasTex('desk-shadow', 128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,0.55)');
    r.addColorStop(0.55, 'rgba(0,0,0,0.25)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

/** a desk body's lead: out of the top of its plug, lying on the breadboard (lifted only over
 *  what's in its way), bent over the front edge and into the body's near face at height `endY` */
function useDeskLead(part: Part, body: THREE.Vector3, colors: string[], top: number, face: number, endY: number) {
  const parts = useStore((s) => s.parts);
  const wires = useStore((s) => s.wires);
  const cable = useMemo(() => {
    const rot = (-part.rot * Math.PI) / 2;
    const edge = frontOf(part).edge;
    const lie = BB_TOP + 0.6;
    const mid = (colors.length - 1) / 2;
    // what stands between the plug and the front edge: other parts and wire plugs
    let over = lie;
    let past = part.z;
    const lane = (x: number) => Math.abs(x - body.x) < 4;
    for (const o of obstacles(parts.filter((q) => q.id !== part.id)))
      if (body.x > o.x0 - 3 && body.x < o.x1 + 3 && o.z1 > part.z + 1.5 && o.z0 < edge) {
        over = Math.max(over, o.top + 1.5);
        past = Math.max(past, o.z1);
      }
    for (const w of wires)
      for (const id of [w.a, w.b]) {
        const s = SOCKET_BY_ID.get(id);
        if (s && lane(s.x) && s.z > part.z + 1.5 && s.z < edge) {
          over = Math.max(over, s.y + PLUG_H + 1.5);
          past = Math.max(past, s.z + 1.5);
        }
      }
    return colors.map((c, i) => {
      // each strand comes out of its hole in the top of the connector
      const local = new THREE.Vector3(i * P, top - 0.4, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      const start = new THREE.Vector3(part.x, SOCKET_Y, part.z).add(local);
      const x = body.x + (i - mid) * 1.05; // strands side by side once they leave the plug
      const pts = [start, new THREE.Vector3(start.x, start.y + 2, start.z + 2), new THREE.Vector3((start.x + x) / 2, Math.max(over, start.y - 3), start.z + 5)];
      if (over > lie) pts.push(new THREE.Vector3(x, over, past + 1.5), new THREE.Vector3(x, lie + 0.8, Math.min(past + 6, edge - 3)));
      else if (edge - start.z > 12) pts.push(new THREE.Vector3(x, lie + 0.6, start.z + 10));
      pts.push(
        new THREE.Vector3(x, lie, edge - 1.4),
        new THREE.Vector3(x, BB_TOP - 0.6, edge + 0.8),
        new THREE.Vector3(x, Math.max(endY + 2, 5.2), edge + 1.6),
        new THREE.Vector3(x, endY, face - 0.4),
        new THREE.Vector3(x, endY, face + 1.5),
      );
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      return {c, geo: new THREE.TubeGeometry(curve, 120, 0.48, 6)};
    });
  }, [part.x, part.z, part.rot, body.x, body.z, parts, wires, colors, top, face, endY]);
  useEffect(() => () => cable.forEach(({geo}) => geo.dispose()), [cable]);
  return cable.map(({c, geo}) => (
    <mesh key={c} geometry={geo} castShadow>
      <meshStandardMaterial color={c} roughness={0.5} />
    </mesh>
  ));
}

/** desk bodies are in world space, outside their part's own group, so pointing at them selects the part */
function DeskGroup({id, children}: {id: string; children: ReactNode}) {
  return (
    <group
      onPointerDown={(e: ThreeEvent<PointerEvent>) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        useStore.setState({selection: {kind: 'part', id}, wiringFrom: null});
      }}
      onClick={(e) => e.stopPropagation()}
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
      {children}
    </group>
  );
}

/** servo bodies live in world space (on the table), so they never land on the breadboard */
export function ServoBody({part}: {part: Part}) {
  const horn = useRef<THREE.Group>(null);
  const ang = useRef(0);
  const label = servoLabel();
  useFrame((state, dt) => {
    if (!horn.current) return;
    const target = out.servos[part.id];
    if (target == null) return;
    const max = (600 * Math.PI) / 180; // SG90: about 0.1 s per 60°
    const goal = (target * Math.PI) / 180;
    const d = goal - ang.current;
    ang.current += Math.sign(d) * Math.min(Math.abs(d), max * dt);
    horn.current.rotation.y = ang.current - Math.PI / 2;
    if (Math.abs(d) > 0.001) state.invalidate();
  });
  const body = deskBodyAt(part);
  const cable = useDeskLead(part, body, SERVO_LEAD, PLUG_TOP, body.z - SERVO_HALF, 3.2);
  return (
    <DeskGroup id={part.id}>
      {cable}
      {/* end-on: the lead end (local +x) faces the breadboard, the shaft end faces the student */}
      <group position={[body.x, 0, body.z]} rotation-y={Math.PI / 2}>
        <mesh position-y={0.04} rotation-x={-Math.PI / 2} renderOrder={-1}>
          <planeGeometry args={[46, 30]} />
          <meshBasicMaterial map={deskShadow()} transparent depthWrite={false} opacity={0.75} />
        </mesh>
        <mesh position-y={11.35} castShadow>
          <boxGeometry args={[22.8, 22.7, 12.2]} />
          <meshStandardMaterial color="#2a6df4" transparent opacity={0.86} roughness={0.25} />
        </mesh>
        {/* gears seen through the case */}
        {[
          [-5.5, 17, 4.6],
          [2.5, 15, 3.6],
          [5, 9, 3.2],
        ].map(([x, y, r], i) => (
          <mesh key={i} position={[x, y, 0]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[r, r, 6, 24]} />
            <meshStandardMaterial color="#e6e6e2" roughness={0.6} />
          </mesh>
        ))}
        {[1, -1].map((s) => (
          <mesh key={s} position={[0, 8, 6.15 * s]} rotation-y={s > 0 ? 0 : Math.PI}>
            <planeGeometry args={[18, 9]} />
            <meshStandardMaterial map={label} roughness={0.6} />
          </mesh>
        ))}
        {/* mounting ears with screw holes */}
        <mesh position-y={16.2} castShadow>
          <boxGeometry args={[32.3, 2.4, 12.2]} />
          <meshStandardMaterial color="#2a6df4" transparent opacity={0.92} roughness={0.25} />
        </mesh>
        {[-14, 14].map((x) => (
          <mesh key={x} position={[x, 17.45, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[1.05, 20]} />
            <meshBasicMaterial color="#0d1c3a" />
          </mesh>
        ))}
        <mesh position={[-5.5, 23.9, 0]}>
          <cylinderGeometry args={[5.9, 5.9, 2.4, 32]} />
          <meshStandardMaterial color="#2a6df4" transparent opacity={0.9} roughness={0.25} />
        </mesh>
        <mesh position={[-5.5, 25.6, 0]}>
          <cylinderGeometry args={[2.4, 2.4, 1.2, 24]} />
          <meshStandardMaterial color="#f5f6f8" />
        </mesh>
        <group ref={horn} position={[-5.5, 26.9, 0]} rotation-y={-Math.PI / 2}>
          <ServoHorn />
        </group>
      </group>
    </DeskGroup>
  );
}

function ServoHorn() {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 3.6, Math.PI / 2, (3 * Math.PI) / 2, false);
    s.lineTo(15.5, -1.6);
    s.absarc(15.5, 0, 1.6, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(0, 3.6);
    for (let i = 0; i < 6; i++) {
      const h = new THREE.Path();
      h.absarc(4.6 + i * 2.1, 0, 0.42, 0, Math.PI * 2, true);
      s.holes.push(h);
    }
    const g = new THREE.ExtrudeGeometry(s, {depth: 1.4, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 2});
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  return (
    <mesh geometry={geo} castShadow>
      <meshStandardMaterial color="#f7f7f5" roughness={0.45} />
    </mesh>
  );
}

