// Extra breadboards a student can put on the desk next to the OBO PLAY: mini (170 holes, no
// rails), half (400, like the one on the board) and full (830). Their holes join up exactly like
// the built-in breadboard's: five per column half, and each power rail along its length.

import {P, RAILS, ROWS, rowModelY} from '../board/layout';

import type {Socket} from './sockets';

export type BoardSize = 'mini' | 'half' | 'full';
export type Breadboard = {id: string; size: BoardSize; x: number; z: number};

export const BOARD_SPECS: Record<BoardSize, {name: string; cols: number; rail: number; w: number; d: number; holes: number}> = {
  mini: {name: 'Mini breadboard', cols: 17, rail: 0, w: 46, d: 35, holes: 170},
  half: {name: 'Half breadboard', cols: 30, rail: 25, w: 82.5, d: 54.5, holes: 400},
  full: {name: 'Full breadboard', cols: 63, rail: 50, w: 165, d: 54.5, holes: 830},
};

/** body height: their tops line up with the built-in breadboard's (which stands on the PCB) */
export const BOARD_H = 10.1;

/** x of rail hole n: groups of five with a gap, centred */
export const railOffset = (n: number, count: number) => {
  const span = Math.ceil(count / 5) * 6 - 1;
  return (Math.floor(n / 5) * 6 + (n % 5) - (span - 1) / 2) * P;
};
export const colOffset = (col: number, cols: number) => (col - 1 - (cols - 1) / 2) * P;

export function boardSockets(b: Breadboard): Socket[] {
  const s = BOARD_SPECS[b.size];
  const out: Socket[] = [];
  for (let col = 1; col <= s.cols; col++)
    ROWS.forEach((row, r) =>
      out.push({id: `${b.id}:${row}${col}`, kind: 'hole', x: b.x + colOffset(col, s.cols), y: BOARD_H, z: b.z - rowModelY(r), bus: `${b.id}:col${col}${r < 5 ? 'top' : 'bot'}`, label: `${row}${col}`, board: b.id}),
    );
  if (s.rail)
    for (const rail of RAILS)
      for (let n = 0; n < s.rail; n++)
        out.push({
          id: `${b.id}:${rail.id}${n}`,
          kind: 'rail',
          x: b.x + railOffset(n, s.rail),
          y: BOARD_H,
          z: b.z - rail.y,
          bus: `${b.id}:rail${rail.id}`,
          label: `${rail.id.startsWith('T') ? 'top' : 'bottom'} ${rail.sign === '+' ? '+' : '−'} rail`,
          board: b.id,
        });
  return out;
}

export type Rect = {x0: number; x1: number; z0: number; z1: number};
export const boardRect = (b: Pick<Breadboard, 'size' | 'x' | 'z'>): Rect => {
  const s = BOARD_SPECS[b.size];
  return {x0: b.x - s.w / 2, x1: b.x + s.w / 2, z0: b.z - s.d / 2, z1: b.z + s.d / 2};
};
const overlaps = (a: Rect, b: Rect, gap = 1) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;

/** the OBO PLAY's PCB, with its servo corner in front */
const PCB: Rect = {x0: -50, x1: 50, z0: -50, z1: 50};
export const DESK = 230;

/** why a breadboard can't stand here, or null */
export function boardBlocked(b: Pick<Breadboard, 'size' | 'x' | 'z'>, others: Breadboard[], keepClear: Rect[] = [], skip?: string): string | null {
  const r = boardRect(b);
  if (Math.max(Math.abs(r.x0), Math.abs(r.x1), Math.abs(r.z0), Math.abs(r.z1)) > DESK) return 'That’s off the edge of the desk';
  if (overlaps(r, PCB)) return 'It would sit on the OBO PLAY: put it on the desk beside it';
  if (others.some((o) => o.id !== skip && overlaps(r, boardRect(o)))) return 'It would bump into the other breadboard';
  if (keepClear.some((k) => overlaps(r, k))) return 'It would bump into the servo';
  return null;
}

/** snap a board centre so its holes stay on the 2.54 mm grid */
export const snapBoard = (v: number) => Math.round(v / (P / 2)) * (P / 2);
