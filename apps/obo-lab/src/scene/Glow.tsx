import {forwardRef} from 'react';
import * as THREE from 'three';

import {glowTexture} from './textures';

/** additive halo sprite: a cheap stand-in for bloom around lit LEDs */
export const Glow = forwardRef<THREE.Sprite, {position?: [number, number, number]; color: string; size: number; opacity: number}>(
  function Glow({position, color, size, opacity}, ref) {
    return (
      <sprite ref={ref} position={position} scale={[size, size, 1]} visible={opacity > 0.01} renderOrder={10} raycast={() => null}>
        <spriteMaterial map={glowTexture()} color={color} opacity={opacity} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    );
  },
);
