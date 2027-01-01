// Procedural textures, drawn once on canvases.

import * as THREE from 'three';

import {BB, ROWS, holeX, holeZ} from '../board/layout';

const FONT = '"Public Sans Variable", "Public Sans", system-ui, sans-serif';

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const cache = new Map<string, THREE.Texture>();
const memo = (key: string, make: () => THREE.Texture) => {
  let t = cache.get(key);
  if (!t) cache.set(key, (t = make()));
  return t;
};

// ---------------------------------------------------------------------------------- breadboard labels

/** row letters and column numbers, drawn over the exported breadboard (24 px/mm, transparent) */
export const breadboardLabels = () =>
  memo('bb-labels', () =>
    canvasTexture(Math.round(BB.w * 24), Math.round(BB.d * 24), (g) => {
      const S = 24;
      const X = (x: number) => (x - (BB.cx - BB.w / 2)) * S;
      const Z = (z: number) => (z - (BB.cz - BB.d / 2)) * S;
      g.fillStyle = '#8b8a84';
      g.font = `700 ${1.35 * S}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      ROWS.forEach((row, r) => {
        g.fillText(row, X(holeX(1) - 2.2), Z(holeZ(r)));
        g.fillText(row, X(holeX(30) + 2.2), Z(holeZ(r)));
      });
      for (let c = 1; c <= 30; c++) {
        if (c !== 1 && c % 5) continue;
        g.fillText(String(c), X(holeX(c)), Z(holeZ(0) - 2.1));
        g.fillText(String(c), X(holeX(c)), Z(holeZ(9) + 2.1));
      }
    }),
  );

// ---------------------------------------------------------------------------------- misc

export const glowTexture = () =>
  memo('glow', () =>
    canvasTexture(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.18, 'rgba(255,255,255,0.65)');
      r.addColorStop(0.5, 'rgba(255,255,255,0.14)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    }),
  );

export const ldrTexture = () =>
  memo('ldr', () =>
    canvasTexture(128, 128, (g) => {
      g.fillStyle = '#d8d2c6';
      g.beginPath();
      g.arc(64, 64, 62, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#b5512c';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(22, 30);
      for (let i = 0; i < 5; i++) {
        const y = 30 + i * 17;
        g.lineTo(106, y);
        g.lineTo(106, y + 8.5);
        g.lineTo(22, y + 8.5);
        if (i < 4) g.lineTo(22, y + 17);
      }
      g.stroke();
    }),
  );

export const RESISTOR_BAND = ['#1a1a1a', '#7b4a21', '#e03131', '#f08c00', '#fcc419', '#2f9e44', '#1c7ed6', '#7048e8', '#868e96', '#f8f9fa'];

/** colour bands for a resistor value: digit, digit, multiplier, gold */
export function resistorBands(ohms: number): string[] {
  const exp = Math.max(0, Math.floor(Math.log10(Math.max(ohms, 10))) - 1);
  const digits = Math.round(ohms / 10 ** exp);
  const d1 = Math.floor(digits / 10) % 10;
  const d2 = digits % 10;
  return [RESISTOR_BAND[d1], RESISTOR_BAND[d2], RESISTOR_BAND[Math.min(exp, 9)], '#c8a24a'];
}
