// The OBO PLAY itself: the production model exported from RoboticGen/obo-pcbs (KiCad 10 board,
// copper, mask, silkscreen and every STEP/VRML part, via tools/export_glb.py), compressed with
// meshopt (see tools/build_board_model.sh). On top of it go only the things that change at
// run time: the OLED pixels, the DevKit LEDs and the breadboard's row/column labels.

import {useGLTF} from '@react-three/drei';
import {useFrame} from '@react-three/fiber';
import {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';

import {BB, BB_TOP, DEVKIT, OLED, kx, kz} from '../board/layout';
import {boardRails} from '../circuit/power';
import {out} from '../sim/engine';
import {useStore} from '../store';
import {Glow} from './Glow';
import {breadboardLabels} from './textures';

const MODEL = '/models/obo-play.glb';

export function Board() {
  const {scene} = useGLTF(MODEL, false, true);
  const rails = boardRails(useStore((s) => s.battery));
  useLayoutEffect(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) mat.envMapIntensity = 1.15;
    });
  }, [scene]);
  return (
    <group>
      {/* glTF is in metres with KiCad's origin; the simulator works in mm centred on the board */}
      <primitive object={scene} scale={1000} position={[-150, 0, -110]} />
      <BreadboardLabels />
      <OledScreen />
      <DevKitLeds powered={rails.v33 > 2} />
      {/* OBO PLAY power LED (PWR, LED0805-RD) on the 5 V rail */}
      {rails.v5 > 2 && <Glow position={[kx(194.869), 2.6, kz(69.398)]} color="#ff3b30" size={7} opacity={0.6} />}
    </group>
  );
}

useGLTF.preload(MODEL, false, true);

function BreadboardLabels() {
  return (
    <mesh position={[BB.cx, BB_TOP + 0.03, BB.cz]} rotation-x={-Math.PI / 2} renderOrder={2}>
      <planeGeometry args={[BB.w, BB.d]} />
      <meshBasicMaterial map={breadboardLabels()} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function OledScreen() {
  const tex = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array(128 * 64 * 4), 128, 64, THREE.RGBAFormat);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    return t;
  }, []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const seen = useRef(-1);
  useFrame(() => {
    const o = out.oled;
    const map = mat.current?.map as THREE.DataTexture | null | undefined;
    if (!map || o.version === seen.current) return;
    seen.current = o.version;
    const px = map.image.data as Uint8Array;
    const k = 0.35 + (o.contrast / 255) * 0.65;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        let on = o.on && (o.fb[(y >> 3) * 128 + x] >> (y & 7)) & 1;
        if (o.on && o.invert) on = on ? 0 : 1;
        const i = ((63 - y) * 128 + x) * 4;
        px[i] = on ? 205 * k : 2;
        px[i + 1] = on ? 238 * k : 3;
        px[i + 2] = on ? 255 * k : 5;
        px[i + 3] = 255;
      }
    }
    map.needsUpdate = true;
  });
  return (
    <mesh position={[OLED.cx, OLED.y + 0.02, OLED.cz]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[OLED.screen.w, OLED.screen.d]} />
      <meshBasicMaterial ref={mat} map={tex} toneMapped={false} />
    </mesh>
  );
}

/** the DevKit's red power LED and blue GPIO2 LED, beside the micro-USB */
function DevKitLeds({powered}: {powered: boolean}) {
  const blue = useRef<THREE.MeshStandardMaterial>(null);
  const glow = useRef<THREE.Sprite>(null);
  const x = DEVKIT.x0 + 9.5;
  const y = DEVKIT.top;
  useFrame((state, dt) => {
    const m = blue.current;
    if (!m) return;
    const target = out.onboardLed;
    const next = THREE.MathUtils.damp(m.emissiveIntensity / 4, target, 30, dt);
    m.emissiveIntensity = next * 4;
    if (glow.current) {
      glow.current.material.opacity = next;
      glow.current.visible = next > 0.01;
    }
    if (Math.abs(next - target) > 0.002) state.invalidate();
  });
  return (
    <group>
      <mesh position={[x, y + 0.3, DEVKIT.z0 + 4.2]}>
        <boxGeometry args={[1.6, 0.6, 0.9]} />
        <meshStandardMaterial color="#ff3b30" emissive="#ff2d20" emissiveIntensity={powered ? 2.2 : 0} />
      </mesh>
      {powered && <Glow position={[x, y + 1.2, DEVKIT.z0 + 4.2]} color="#ff3b30" size={5} opacity={0.5} />}
      <mesh position={[x, y + 0.3, DEVKIT.z1 - 4.2]}>
        <boxGeometry args={[1.6, 0.6, 0.9]} />
        <meshStandardMaterial ref={blue} color="#7fb2ff" emissive="#2f7dff" emissiveIntensity={0} />
      </mesh>
      <Glow ref={glow} position={[x, y + 1.2, DEVKIT.z1 - 4.2]} color="#3d8bff" size={11} opacity={0} />
    </group>
  );
}
