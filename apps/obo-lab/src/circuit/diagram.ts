// A friendly circuit diagram built from the breadboard. The DevKit sits on the left with only
// the pins in use, every part becomes a simple symbol, and each connection (a jumper wire or a
// breadboard row, which the student can't tell apart in a diagram) is one line in the colour of
// its wire. GND and power use their usual symbols at each part instead of long lines, so the
// drawing stays small enough to follow with a finger.

import {LABEL_NET} from '../board/layout';
import {PARTS, type Part, type PartType} from './parts';
import {buildNets, type Wire} from './solve';
import {SOCKET_BY_ID} from './sockets';

export type NetKind = 'gnd' | 'power' | 'signal' | 'open';
export type Term = {part: string; leg: string; hint: string; x: number; y: number; side: 'l' | 'r'; net: string; kind: NetKind};
export type DNode = {id: string; type: PartType | 'board'; x: number; y: number; w: number; h: number; terms: Term[]};
export type DLine = {net: string; color: string | null; label: string; segs: [number, number, number, number][]; dots: [number, number][]; paths: string[]};
export type Diagram = {nodes: DNode[]; lines: DLine[]; w: number; h: number; empty: boolean};

/** parts drawn as a two-legged symbol (the button's four legs are two pairs) */
export const TWO_LEG: ReadonlySet<PartType> = new Set(['led', 'resistor', 'ldr', 'buzzer', 'button']);

const BOARD_W = 132;
const COL_W = 210;
const FIRST_GAP = 96;
const PART_W = 104;
const PART_H = 46;
const MOD_W = 150;
const PIN_STEP = 24;
const ROW_GAP = 34;
const TOP = 80;

const BOARD_LABEL: Record<string, string> = Object.fromEntries(Object.entries(LABEL_NET).map(([k, v]) => [v, k]));
/** silkscreen name of a board net: GPIO27 -> D27, GPIO1 -> TX0 */
export const pinLabel = (net: string) => BOARD_LABEL[net] ?? (net.startsWith('GPIO') ? `D${net.slice(4)}` : net);
const isBoardPin = (net: string) => net.startsWith('GPIO') || net === 'EN';
const gpioNum = (net: string) => (net.startsWith('GPIO') ? +net.slice(4) : 99);

export function layoutDiagram(parts: Part[], wires: Wire[]): Diagram {
  const dsu = buildNets(parts, wires);

  // the terminals of each part: one per leg, or one per group of joined legs
  const termsOf = new Map<string, {leg: string; hint: string; net: string}[]>();
  const onNet = new Map<string, string[]>(); // net -> part ids (one entry per terminal)
  for (const p of parts) {
    const def = PARTS[p.type];
    const skip = new Set((def.buses ?? []).flatMap((b) => b.slice(1)));
    const ts = def.legs.filter((l) => !skip.has(l.name)).map((l) => ({leg: l.name, hint: l.hint, net: dsu.find(`${p.id}:${l.name}`)}));
    termsOf.set(p.id, ts);
    for (const t of ts) onNet.set(t.net, [...(onNet.get(t.net) ?? []), p.id]);
  }
  const kindOf = (net: string): NetKind =>
    net === 'GND' ? 'gnd' : net === '3V3' || net === '5V' ? 'power' : isBoardPin(net) || (onNet.get(net)?.length ?? 0) > 1 ? 'signal' : 'open';
  const signalNets = (id: string) => termsOf.get(id)!.filter((t) => kindOf(t.net) === 'signal').map((t) => t.net);

  // columns: how many parts away from the DevKit each part is
  const dist = new Map<string, number>();
  const bfs = (seeds: string[]) => {
    const queue = [...seeds];
    for (const s of seeds) dist.set(s, 1);
    while (queue.length) {
      const id = queue.shift()!;
      for (const net of signalNets(id)) {
        if (isBoardPin(net)) continue;
        for (const q of onNet.get(net) ?? []) {
          if (dist.has(q)) continue;
          dist.set(q, dist.get(id)! + 1);
          queue.push(q);
        }
      }
    }
  };
  bfs(parts.filter((p) => signalNets(p.id).some(isBoardPin)).map((p) => p.id));
  for (const p of parts) if (!dist.has(p.id)) bfs([p.id]);

  // groups: parts joined by signal lines are drawn together, in GPIO order
  const group = new Map<string, string>();
  const root = (id: string): string => (group.get(id) === id || !group.has(id) ? id : root(group.get(id)!));
  for (const p of parts) group.set(p.id, p.id);
  for (const [net, ids] of onNet) if (kindOf(net) === 'signal') for (const id of ids.slice(1)) group.set(root(id), root(ids[0]));
  const groups = new Map<string, Part[]>();
  for (const p of parts) groups.set(root(p.id), [...(groups.get(root(p.id)) ?? []), p]);
  const pinsOf = (g: Part[]) => [...new Set(g.flatMap((p) => signalNets(p.id).filter(isBoardPin)))].sort((a, b) => gpioNum(a) - gpioNum(b));
  const ordered = [...groups.values()].sort((a, b) => gpioNum(pinsOf(a)[0] ?? 'x') - gpioNum(pinsOf(b)[0] ?? 'x'));

  const colX = (c: number) => BOARD_W + FIRST_GAP + (c - 1) * COL_W;
  const nodes: DNode[] = [];
  const termAt = new Map<string, Term[]>(); // net -> placed terminals
  const place = (t: Term) => termAt.set(t.net, [...(termAt.get(t.net) ?? []), t]);
  const boardTerms: Term[] = [];
  let cursor = TOP;

  for (const g of ordered) {
    const pins = pinsOf(g);
    pins.forEach((net, i) => {
      const t: Term = {part: 'board', leg: pinLabel(net), hint: net, x: BOARD_W, y: cursor + PIN_STEP + i * PIN_STEP * 1.6, side: 'r', net, kind: 'signal'};
      boardTerms.push(t);
      place(t);
    });
    let bottom = pins.length ? cursor + PIN_STEP + (pins.length - 1) * PIN_STEP * 1.6 + PIN_STEP : cursor;
    const cols = Math.max(...g.map((p) => dist.get(p.id)!));
    for (let c = 1; c <= cols; c++) {
      // each part lines up with the connections it gets from the left
      const inCol = g
        .filter((p) => dist.get(p.id) === c)
        .map((p) => {
          const ts = termsOf.get(p.id)!;
          const incoming = ts.filter((t) => kindOf(t.net) === 'signal' && termAt.has(t.net));
          const want = incoming.length ? incoming.reduce((s, t) => s + termAt.get(t.net)![0].y, 0) / incoming.length : cursor + PIN_STEP;
          return {p, ts, incoming: new Set(incoming.map((t) => t.leg)), want};
        })
        .sort((a, b) => a.want - b.want);
      let free = cursor;
      for (const {p, ts, incoming, want} of inCol) {
        const x = colX(c);
        const score = (t: (typeof ts)[number]) => (incoming.has(t.leg) ? 0 : {power: 1, signal: 2, open: 3, gnd: 4}[kindOf(t.net)]);
        let node: DNode;
        if (TWO_LEG.has(p.type)) {
          const [l, r] = [...ts].sort((a, b) => score(a) - score(b));
          const y = Math.max(want, free + PART_H / 2);
          node = {
            id: p.id,
            type: p.type,
            x,
            y: y - PART_H / 2,
            w: PART_W,
            h: PART_H,
            terms: [
              {part: p.id, ...l, x, y, side: 'l', kind: kindOf(l.net)},
              {part: p.id, ...r, x: x + PART_W, y, side: 'r', kind: kindOf(r.net)},
            ],
          };
        } else {
          // modules: signal pins on the left, power and GND on the right
          const left = ts.filter((t) => kindOf(t.net) === 'signal' || kindOf(t.net) === 'open');
          // power above GND, so their symbols point away from each other
          const right = ts.filter((t) => !left.includes(t)).sort((a, b) => (kindOf(a.net) === 'gnd' ? 1 : 0) - (kindOf(b.net) === 'gnd' ? 1 : 0));
          const h = Math.max(left.length, right.length, 2) * PIN_STEP + PIN_STEP + 20;
          const first = Math.max(0, left.findIndex((t) => incoming.has(t.leg)));
          const top = Math.max(want - (PIN_STEP + 20 + first * PIN_STEP), free);
          node = {
            id: p.id,
            type: p.type,
            x,
            y: top,
            w: MOD_W,
            h,
            terms: [
              ...left.map((t, i) => ({part: p.id, ...t, x, y: top + PIN_STEP + 20 + i * PIN_STEP, side: 'l' as const, kind: kindOf(t.net)})),
              ...right.map((t, i) => ({part: p.id, ...t, x: x + MOD_W, y: top + PIN_STEP + 20 + i * PIN_STEP, side: 'r' as const, kind: kindOf(t.net)})),
            ],
          };
        }
        node.terms.forEach(place);
        nodes.push(node);
        free = node.y + node.h + ROW_GAP;
        bottom = Math.max(bottom, node.y + node.h);
      }
    }
    cursor = bottom + ROW_GAP * 1.6;
  }

  const boardH = Math.max(150, (boardTerms.at(-1)?.y ?? 0) + PIN_STEP * 1.5 - TOP + 20);
  nodes.unshift({id: 'board', type: 'board', x: 0, y: TOP - 60, w: BOARD_W, h: boardH + 40, terms: boardTerms});

  // lines: from every terminal across to a vertical trunk in the gap after the leftmost column
  const colour = new Map<string, string>();
  for (const w of wires) {
    const s = SOCKET_BY_ID.get(w.a);
    if (s && !colour.has(dsu.find(s.bus))) colour.set(dsu.find(s.bus), w.color);
  }
  const name = (t: Term) => (t.part === 'board' ? `${t.leg} pin` : `${PARTS[parts.find((p) => p.id === t.part)!.type].name} ${t.hint.replace(/ \(.*\)$/, '')}`);
  const nets = [...termAt]
    .filter(([net, ts]) => kindOf(net) === 'signal' && ts.length > 1)
    .map(([net, ts]) => {
      const from = ts.filter((t) => t.side === 'r');
      const to = ts.filter((t) => t.side === 'l');
      const mean = (xs: Term[]) => xs.reduce((s, t) => s + t.y, 0) / Math.max(1, xs.length);
      const gapAt = from.length ? Math.max(...from.map((t) => t.x)) : Math.min(...ts.map((t) => t.x)) - 40;
      // in each gap, lines heading down take the inner lanes (topmost source innermost last) and
      // lines heading up the outer ones, so their trunks don't cut across each other
      const down = mean(to) >= mean(from);
      return {net, ts, gapAt, key: down ? -mean(from) : 1e5 + mean(from)};
    })
    .sort((a, b) => a.gapAt - b.gapAt || a.key - b.key);
  const lanes = new Map<number, number>();
  const lines: DLine[] = [];
  for (const {net, ts, gapAt} of nets) {
    const lane = lanes.get(gapAt) ?? 0;
    lanes.set(gapAt, lane + 1);
    const tx = gapAt + 18 + lane * 11;
    const ys = ts.map((t) => t.y);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const segs: DLine['segs'] = ts.map((t) => [t.x, t.y, tx, t.y]);
    if (y1 > y0) segs.push([tx, y0, tx, y1]);
    const dots = ts.filter((t) => t.y > y0 && t.y < y1).map((t) => [tx, t.y] as [number, number]);
    if (ts.length > 2) for (const y of [y0, y1]) if (ts.filter((t) => t.y === y).length > 1) dots.push([tx, y]);
    // drawn with rounded corners where a line turns onto the trunk (T-joins stay square, with a dot)
    const paths: string[] = [];
    const corner = {top: 0, bottom: 0};
    for (const t of ts) {
      const turns = y1 > y0 && (t.y === y0 || t.y === y1) && ts.filter((u) => u.y === t.y).length === 1;
      if (!turns) {
        paths.push(`M${t.x} ${t.y}H${tx}`);
        continue;
      }
      const dir = Math.sign(tx - t.x) || 1;
      const down = t.y === y0 ? 1 : -1;
      const r = Math.min(10, Math.abs(tx - t.x), (y1 - y0) / 2);
      corner[down > 0 ? 'top' : 'bottom'] = r;
      paths.push(`M${t.x} ${t.y}H${tx - dir * r}Q${tx} ${t.y} ${tx} ${t.y + down * r}`);
    }
    if (y1 > y0) paths.push(`M${tx} ${y0 + corner.top}V${y1 - corner.bottom}`);
    lines.push({net, color: colour.get(net) ?? null, label: ts.map(name).join(' · '), segs, dots, paths});
  }

  const w = Math.max(...nodes.map((n) => n.x + n.w)) + 90;
  const h = Math.max(...nodes.map((n) => n.y + n.h)) + 40;
  return {nodes, lines, w, h, empty: parts.length === 0};
}
