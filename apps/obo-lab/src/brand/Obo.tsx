// Obo Junior, the RoboticGen Academy mascot, from the official front view
// (RoboticGen/rgen-brand-hub assets/brands/academy/characters/academy-obo-front.svg).
// The artwork is flat paths; they are grouped here by position (arms, head, eyes, body) so Obo
// can wave, blink and cheer without redrawing him.

import {useMemo} from 'react';

import svg from './obo-junior.svg?raw';

type Part = 'body' | 'head' | 'eyes' | 'leftArm' | 'rightArm';

// path index in the source file -> part (indices from the official SVG)
const GROUPS: Record<Part, number[]> = {
  leftArm: [17, 19, 20, 21],
  rightArm: [22, 23, 24, 25],
  eyes: [9, 10, 12, 13, 14, 15],
  head: [8, 16, 26, 18, 11],
  body: [0, 1, 2, 3, 4, 5, 6, 7],
};

const PATHS = [...svg.matchAll(/<path d="([^"]+)"[^>]*?fill="([^"]+)"/g)].map((m) => ({d: m[1], fill: m[2]}));

export type OboMood = 'idle' | 'wave' | 'cheer' | 'think' | 'oops';

export function Obo({mood = 'idle', size = 120, className = ''}: {mood?: OboMood; size?: number; className?: string}) {
  const parts = useMemo(() => {
    const pick = (ids: number[]) => ids.map((i) => PATHS[i]).filter(Boolean);
    return Object.fromEntries((Object.keys(GROUPS) as Part[]).map((k) => [k, pick(GROUPS[k])])) as Record<Part, {d: string; fill: string}[]>;
  }, []);
  const draw = (k: Part) => parts[k].map((p, i) => <path key={i} d={p.d} fill={p.fill} />);
  return (
    <svg
      className={`obo obo-${mood} ${className}`}
      viewBox="250 290 1080 950"
      width={size}
      height={(size * 950) / 1080}
      role="img"
      aria-label="Obo Junior"
    >
      <g className="obo-all">
        <g className="obo-arm obo-arm-l">{draw('leftArm')}</g>
        <g className="obo-arm obo-arm-r">{draw('rightArm')}</g>
        <g className="obo-body">{draw('body')}</g>
        <g className="obo-head">
          {draw('head')}
          <g className="obo-eyes">{draw('eyes')}</g>
        </g>
      </g>
    </svg>
  );
}
