// Every place a leg or jumper can plug in: breadboard holes, power rails and the two breakout
// headers. Like Fritzing's breadboard part, holes that are shorted together share a `bus`
// (a column strip, a rail, or a fixed board net such as GPIO23).

import {
  BB_TOP,
  HEADERS,
  HEADER_TOP,
  RAILS,
  RAIL_COUNT,
  ROWS,
  headerPadX,
  holeX,
  holeZ,
  netOfLabel,
  railX,
  railZ,
} from '../board/layout';

export type SocketKind = 'hole' | 'rail' | 'header';
export type Socket = {
  id: string;
  kind: SocketKind;
  x: number;
  y: number;
  z: number;
  bus: string;
  /** short human label: "a12", "+ rail", "D23" */
  label: string;
  /** the extra breadboard on the desk this hole belongs to (none: the OBO PLAY's own) */
  board?: string;
};

const base: Socket[] = [];
const list = base;

for (let col = 1; col <= 30; col++) {
  ROWS.forEach((row, r) => {
    list.push({
      id: `bb:${row}${col}`,
      kind: 'hole',
      x: holeX(col),
      y: BB_TOP,
      z: holeZ(r),
      bus: `col${col}${r < 5 ? 'top' : 'bot'}`,
      label: `${row}${col}`,
    });
  });
}

for (const rail of RAILS) {
  for (let n = 0; n < RAIL_COUNT; n++) {
    list.push({
      id: `bb:${rail.id}${n}`,
      kind: 'rail',
      x: railX(n),
      y: BB_TOP,
      z: railZ(rail.id),
      bus: `rail${rail.id}`,
      label: `${rail.id.startsWith('T') ? 'top' : 'bottom'} ${rail.sign === '+' ? '+' : '−'} rail`,
    });
  }
}

for (const key of ['h1', 'h2'] as const) {
  const h = HEADERS[key];
  h.labels.forEach((label, i) => {
    list.push({
      id: `${key}:${label}`,
      kind: 'header',
      x: headerPadX(h, i + 1),
      y: HEADER_TOP,
      z: h.cz,
      bus: netOfLabel(label),
      label,
    });
  });
}

// the built-in holes never change; extra breadboards on the desk add theirs (see setExtraSockets)
export let SOCKETS: readonly Socket[] = base;
export const SOCKET_BY_ID = new Map(base.map((s) => [s.id, s]));
export const socketsOnBus = (bus: string) => SOCKETS.filter((s) => s.bus === bus);

// Spatial lookup on a 0.5 mm grid so hover/snapping never loops over every socket.
const grid = new Map<string, Socket>();
const index = () => {
  grid.clear();
  for (const s of SOCKETS) grid.set(`${Math.round(s.x * 2)},${Math.round(s.z * 2)}`, s);
};
index();

/** replace the extra breadboards' holes (called whenever boards are added, moved or removed) */
export function setExtraSockets(extra: Socket[]) {
  SOCKETS = extra.length ? [...base, ...extra] : base;
  SOCKET_BY_ID.clear();
  for (const s of SOCKETS) SOCKET_BY_ID.set(s.id, s);
  index();
}

/** the socket within `tol` mm of (x, z), if any */
export function socketAt(x: number, z: number, tol = 1.0): Socket | undefined {
  let best: Socket | undefined;
  let bestD = tol * tol;
  const gx = Math.round(x * 2);
  const gz = Math.round(z * 2);
  const r = Math.ceil(tol * 2);
  for (let i = -r; i <= r; i++) {
    for (let j = -r; j <= r; j++) {
      const s = grid.get(`${gx + i},${gz + j}`);
      if (!s) continue;
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d <= bestD) {
        bestD = d;
        best = s;
      }
    }
  }
  return best;
}

/** nearest socket of any kind (for snapping a dragged part) within a generous radius */
export function nearestSocket(x: number, z: number, maxDist = 6): Socket | undefined {
  let best: Socket | undefined;
  let bestD = maxDist * maxDist;
  for (const s of SOCKETS) {
    const d = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export const HEADER_SOCKET_TOP = HEADER_TOP;
