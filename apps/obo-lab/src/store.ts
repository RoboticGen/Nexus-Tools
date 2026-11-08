import {create} from 'zustand';
import {legSockets, PARTS, type Part, type PartProps, type PartType} from './circuit/parts';
import type {MeterMode} from './circuit/meter';
import type {Battery} from './circuit/power';
import type {Warning, Wire} from './circuit/solve';
import {EXAMPLES} from './examples';

export type Selection = {kind: 'part' | 'wire' | 'battery'; id: string} | null;
export type RunState = 'idle' | 'booting' | 'running' | 'done' | 'error';
/** `open`: the program printed this line without a newline yet, so more text joins it */
export type ConsoleLine = {kind: 'out' | 'err' | 'sys'; text: string; open?: boolean};
export type CameraView = 'angle' | 'top' | 'front' | 'code';

type Circuit = {parts: Part[]; wires: Wire[]};

export type State = Circuit & {
  /** 2×18650 pack plugged into the BAT connector */
  battery: Battery | null;
  code: string;
  projectName: string;
  selection: Selection;
  placing: {type: PartType; props: PartProps; rot: number} | null;
  wiringFrom: string | null;
  /** multimeter tool: probe socket ids, and which probe the next tap places */
  meter: {mode: MeterMode; red: string | null; black: string | null; next: 'red' | 'black'} | null;
  wireColor: string | 'auto';
  hoverSocket: string | null;
  pressed: Set<string>;
  run: RunState;
  console: ConsoleLine[];
  /** the running program is blocked in input() */
  awaitingInput: boolean;
  errorLine: number | null;
  currentLine: number | null;
  warnings: Warning[];
  view: {name: CameraView; nonce: number};
  past: Circuit[];
  future: Circuit[];
  toast: {text: string; nonce: number} | null;
  celebrate: number;
  /** what Obo is saying in the corner */
  tip: {text: string; mood: 'wave' | 'oops' | 'think' | 'cheer'} | null;
};

const SAVE_KEY = 'obo-play-sim:v1';

let nextId = 1;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(nextId++).toString(36)}`;

function load(): Partial<State> {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.parts) && Array.isArray(s.wires) && typeof s.code === 'string') return s;
    }
  } catch {
    /* private mode or corrupt save: start fresh */
  }
  const ex = EXAMPLES[0];
  return {parts: ex.parts, wires: ex.wires, code: ex.code, projectName: ex.title};
}

/** saved files and storage are untrusted: keep only a well-formed pack */
function asBattery(b: unknown): Battery | null {
  const v = b as Partial<Battery> | null;
  return v && typeof v.charge === 'number' ? {charge: Math.min(1, Math.max(0, v.charge)), usb: v.usb !== false} : null;
}

const initial = load();

export const useStore = create<State>(() => ({
  parts: initial.parts ?? [],
  wires: initial.wires ?? [],
  battery: asBattery(initial.battery),
  code: initial.code ?? '',
  projectName: initial.projectName ?? 'My project',
  selection: null,
  placing: null,
  wiringFrom: null,
  meter: null,
  wireColor: 'auto',
  hoverSocket: null,
  pressed: new Set(),
  run: 'idle',
  console: [],
  awaitingInput: false,
  errorLine: null,
  currentLine: null,
  warnings: [],
  view: {name: 'angle', nonce: 0},
  past: [],
  future: [],
  toast: null,
  celebrate: 0,
  tip: null,
}));

const get = useStore.getState;
const set = useStore.setState;

// autosave (debounced)
let saveTimer = 0;
useStore.subscribe((s, prev) => {
  if (s.parts === prev.parts && s.wires === prev.wires && s.battery === prev.battery && s.code === prev.code && s.projectName === prev.projectName) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      const {parts, wires, battery, code, projectName} = get();
      localStorage.setItem(SAVE_KEY, JSON.stringify({parts, wires, battery, code, projectName}));
    } catch {
      /* storage full or blocked: keep working without saving */
    }
  }, 400);
});

// ---------------------------------------------------------------------------------- occupancy

/** socket id -> what is plugged in there */
export function occupancy(parts: Part[], wires: Wire[], skip?: string) {
  const used = new Map<string, string>();
  for (const p of parts) {
    if (p.id === skip) continue;
    legSockets(p).forEach((s) => s && used.set(s.id, p.id));
  }
  for (const w of wires) {
    if (w.id === skip) continue;
    used.set(w.a, w.id);
    used.set(w.b, w.id);
  }
  return used;
}

/** can this part sit here? every leg in a free socket */
export function fits(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>, skip?: string) {
  const used = occupancy(get().parts, get().wires, skip);
  const socks = legSockets(p);
  return socks.every((s) => s && !used.has(s.id));
}

// ---------------------------------------------------------------------------------- edits (undoable)

function commit(next: Partial<Circuit>) {
  const {parts, wires, past} = get();
  set({...next, past: [...past.slice(-60), {parts, wires}], future: []});
}

export const actions = {
  undo() {
    const {past, future, parts, wires} = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    set({...prev, past: past.slice(0, -1), future: [{parts, wires}, ...future], selection: null});
  },
  redo() {
    const {past, future, parts, wires} = get();
    const next = future[0];
    if (!next) return;
    set({...next, future: future.slice(1), past: [...past, {parts, wires}], selection: null});
  },
  addPart(type: PartType, x: number, z: number, rot: number, props: PartProps) {
    const id = newId(type.slice(0, 3));
    commit({parts: [...get().parts, {id, type, x, z, rot, props: {...PARTS[type].defaults, ...props}}]});
    set({selection: {kind: 'part', id}});
    return id;
  },
  movePart(id: string, x: number, z: number, rot?: number) {
    commit({parts: get().parts.map((p) => (p.id === id ? {...p, x, z, rot: rot ?? p.rot} : p))});
  },
  rotatePart(id: string) {
    const p = get().parts.find((q) => q.id === id);
    if (!p) return false;
    for (let k = 1; k < 4; k++) {
      const rot = (p.rot + k) % 4;
      if (fits({...p, rot}, id)) {
        actions.movePart(id, p.x, p.z, rot);
        return true;
      }
    }
    toast('No room to turn it here');
    return false;
  },
  setProps(id: string, props: PartProps, undoable = true) {
    const parts = get().parts.map((p) => (p.id === id ? {...p, props: {...p.props, ...props}} : p));
    if (undoable) commit({parts});
    else set({parts});
  },
  addWire(a: string, b: string, color: string) {
    const id = newId('w');
    commit({wires: [...get().wires, {id, a, b, color}]});
    return id;
  },
  setWireColor(id: string, color: string) {
    commit({wires: get().wires.map((w) => (w.id === id ? {...w, color} : w))});
  },
  remove(sel: Selection) {
    if (!sel) return;
    if (sel.kind === 'battery') set({battery: null});
    else if (sel.kind === 'part') commit({parts: get().parts.filter((p) => p.id !== sel.id)});
    else commit({wires: get().wires.filter((w) => w.id !== sel.id)});
    set({selection: null});
  },
  clearBoard() {
    commit({parts: [], wires: []});
    set({selection: null});
  },
  loadExample(id: string) {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    commit({parts: ex.parts, wires: ex.wires});
    set({battery: null, code: ex.code, projectName: ex.title, selection: null, errorLine: null, console: []});
  },
  loadProject(data: {parts: Part[]; wires: Wire[]; battery?: unknown; code: string; projectName?: string}) {
    commit({parts: data.parts, wires: data.wires});
    set({battery: asBattery(data.battery), code: data.code, projectName: data.projectName ?? 'Imported project', selection: null, errorLine: null});
  },
  plugBattery() {
    if (!get().battery) set({battery: {charge: 1, usb: true}});
    set({selection: {kind: 'battery', id: 'battery'}, placing: null, wiringFrom: null});
  },
  setBattery(b: Partial<Battery>) {
    const cur = get().battery;
    if (cur) set({battery: {...cur, ...b}});
  },
  setView(name: CameraView) {
    set({view: {name, nonce: get().view.nonce + 1}});
  },
  print(kind: ConsoleLine['kind'], text: string) {
    const parts = text.split('\n');
    const ends = parts.pop() ?? '';
    const lines: ConsoleLine[] = parts.map((t) => ({kind, text: t}));
    if (ends) lines.push({kind, text: ends, open: kind === 'out'});
    const prev = get().console;
    const last = prev[prev.length - 1];
    if (kind === 'out' && last?.open && lines.length) {
      lines[0] = {...lines[0], text: last.text + lines[0].text};
      set({console: [...prev.slice(0, -1), ...lines].slice(-400)});
    } else set({console: [...prev, ...lines].slice(-400)});
  },
};

export function toast(text: string) {
  set({toast: {text, nonce: (get().toast?.nonce ?? 0) + 1}});
}

/** wire colour picked automatically from what it connects, like a tidy student would */
export function autoColor(bus: string | undefined, n: number) {
  if (bus === 'GND' || bus === 'railT-' || bus === 'railB-') return '#1c1c1e';
  if (bus === '3V3' || bus === '5V' || bus === 'railT+' || bus === 'railB+') return '#ff3b30';
  return ['#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2', '#f2f2f7'][n % 6];
}
