import {toast as notify} from 'sonner';
import {temporal} from 'zundo';
import {create} from 'zustand';

import {boardSockets, type BoardSize, type Breadboard} from './circuit/boards';
import {inRect, keepoutWorld, legSockets, clearOfHeaders, PARTS, rectsOverlap, type Part, type PartProps, type PartType} from './circuit/parts';
import {SOCKET_BY_ID, setExtraSockets} from './circuit/sockets';
import {EXAMPLES} from './examples';

import type {Problem} from './circuit/check';
import type {MeterMode} from './circuit/meter';
import type {Battery} from './circuit/power';
import type {Warning, Wire} from './circuit/solve';

export type Selection = {kind: 'part' | 'wire' | 'board' | 'battery'; id: string} | null;
export type RunState = 'idle' | 'booting' | 'running' | 'done' | 'error';
/** `open`: the program printed this line without a newline yet, so more text joins it */
export type ConsoleLine = {kind: 'out' | 'err' | 'sys'; text: string; open?: boolean};
export type CameraView = 'angle' | 'top' | 'front' | 'code';

type Circuit = {parts: Part[]; wires: Wire[]; boards: Breadboard[]};
/** the circuit as a project keeps it */
export type CircuitFile = Circuit & {battery: Battery | null};

export type State = Circuit & {
  /** 2×18650 pack plugged into the BAT connector */
  battery: Battery | null;
  code: string;
  /** every file in the editor but the board's; `code` is the one that is open */
  files: {name: string; content: string}[];
  projectName: string;
  selection: Selection;
  placing: {type: PartType; props: PartProps; rot: number} | null;
  /** a breadboard being placed from the tray */
  placingBoard: BoardSize | null;
  wiringFrom: string | null;
  /** multimeter tool: probe socket ids, and which probe the next tap places */
  meter: {mode: MeterMode; red: string | null; black: string | null; next: 'red' | 'black'} | null;
  wireColor: string | 'auto';
  hoverSocket: string | null;
  /** the part under the pointer, for showing where its legs are */
  hoverPart: string | null;
  pressed: Set<string>;
  run: RunState;
  console: ConsoleLine[];
  /** the running program is blocked in input() */
  awaitingInput: boolean;
  errorLine: number | null;
  currentLine: number | null;
  warnings: Warning[];
  view: {name: CameraView; nonce: number};
  celebrate: number;
  /** what Obo is saying in the corner */
  tip: {text: string; mood: 'wave' | 'oops' | 'think' | 'cheer'} | null;
  /** debugger: lines with a breakpoint, and where the program is stopped */
  breakpoints: number[];
  /** the code the current run started with */
  ranCode: string | null;
  paused: {line: number; vars: [string, string][]} | null;
  /** a how-to video to show (topic id), and which ones the student has already seen */
  video: string | null;
  seenVideos: string[];
  /** show the circuit as a 2D diagram instead of the 3D board */
  diagram: boolean;
  /** wiring problems found when Run was pressed, waiting for "fix it" or "run anyway" */
  preflight: {problems: Problem[]; stepping: boolean} | null;
};

const SAVE_KEY = 'obo-play-sim:v1';
/** the program an empty board starts with */
export const BLANK = 'from machine import Pin\nimport time\n\n';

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
  return {parts: ex.parts, wires: ex.wires, boards: [], code: ex.code, projectName: ex.title};
}

/** a project from a newer version can hold parts this one doesn't know, which would crash the scene */
const knownParts = (parts: Part[]) => parts.filter((p) => p && p.type in PARTS);

/** saved files and storage are untrusted: keep only a well-formed pack */
function asBattery(b: unknown): Battery | null {
  const v = b as Partial<Battery> | null;
  return v && typeof v.charge === 'number' ? {charge: Math.min(1, Math.max(0, v.charge)), usb: v.usb !== false} : null;
}

const initial = load();
// saved before there were files: only the program
const files = Array.isArray(initial.files) && initial.files[0] ? initial.files : [{name: 'main.py', content: initial.code ?? ''}];
// extra breadboards' holes must exist before anything looks a socket up
setExtraSockets((initial.boards ?? []).flatMap(boardSockets));

export const useStore = create<State>()(
  temporal(
    (): State => ({
    parts: knownParts(initial.parts ?? []),
    wires: initial.wires ?? [],
    boards: initial.boards ?? [],
    battery: asBattery(initial.battery),
    code: files[0].content,
    files,
    projectName: initial.projectName ?? 'My project',
    selection: null,
    placing: null,
    placingBoard: null,
    wiringFrom: null,
    meter: null,
    wireColor: 'auto',
    hoverSocket: null,
    hoverPart: null,
    pressed: new Set(),
    run: 'idle',
    console: [],
    awaitingInput: false,
    errorLine: null,
    currentLine: null,
    warnings: [],
    view: {name: 'angle', nonce: 0},
    celebrate: 0,
    tip: null,
    breakpoints: [],
    ranCode: null,
    paused: null,
    video: null,
    seenVideos: readJSON('obo-play-sim:seen', [] as string[]),
    diagram: false,
    preflight: null,
    }),
    // undo and redo are for the circuit only
    {
      partialize: ({parts, wires, boards}): Circuit => ({parts, wires, boards}),
      equality: (a, b) => a.parts === b.parts && a.wires === b.wires && a.boards === b.boards,
      limit: 60,
    },
  ),
);

function readJSON<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

useStore.subscribe((s, p) => {
  try {
    if (s.seenVideos !== p.seenVideos) localStorage.setItem('obo-play-sim:seen', JSON.stringify(s.seenVideos));
  } catch {
    /* storage blocked: preferences last for this visit only */
  }
});

const get = useStore.getState;
const set = useStore.setState;

// keep the extra breadboards' holes in step with the boards (subscribed first, so it runs before
// any component reads the new state)
useStore.subscribe((s, p) => {
  if (s.boards !== p.boards) setExtraSockets(s.boards.flatMap(boardSockets));
});

// autosave (debounced)
let saveTimer = 0;
let inProject = false;
const SAVED = ['parts', 'wires', 'boards', 'battery', 'code', 'files', 'projectName'] as const;
useStore.subscribe((s, prev) => {
  if (inProject || SAVED.every((k) => s[k] === prev[k])) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      const now = get();
      localStorage.setItem(SAVE_KEY, JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, now[k]]))));
    } catch {
      /* storage full or blocked: keep working without saving */
    }
  }, 400);
});

/** An open project is saved in the database; only other work is kept in this browser. */
export function setInProject(open: boolean) {
  if (open === inProject) return;
  inProject = open;
  if (!open) return;
  clearTimeout(saveTimer);
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* nothing was saved there either */
  }
}

/** what a project saves of the board */
export function circuitFile(): CircuitFile {
  const {parts, wires, boards, battery} = get();
  return {parts, wires, boards, battery};
}

// playing with a sensor isn't work to lose
const PLAY: (keyof PartProps)[] = ['pos', 'light', 'cm', 'motion', 'near', 'tempC', 'humidity'];
const same = (a: unknown, b: unknown) => {
  const text = (v: unknown) => JSON.stringify(v, (key, value) => (PLAY.includes(key as keyof PartProps) ? undefined : value));
  return text(a) === text(b);
};
const STARTS = [{parts: [], wires: [], code: ''}, {parts: [], wires: [], code: BLANK}, ...EXAMPLES];

/** still an example's circuit or an empty board */
export const isStartCircuit = ({parts, wires, boards, battery}: CircuitFile) => !boards.length && !battery && STARTS.some((e) => same([e.parts, e.wires], [parts, wires]));
export const isStartCode = (code: string) => STARTS.some((e) => e.code === code);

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

/** why a part can't sit here, or null if it can: every leg in a free hole, and its body clear of
 *  other bodies, legs and wire plugs (so nothing ends up inside anything else) */
/** a part's name inside a sentence: "the buzzer", but "the LED" */
const called = (t: PartType) => (/[A-Z]{2}/.test(PARTS[t].name) ? PARTS[t].name : PARTS[t].name.toLowerCase());

export function blocked(p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>, skip?: string): string | null {
  const {parts, wires} = get();
  const used = occupancy(parts, wires, skip);
  const socks = legSockets(p);
  if (socks.some((s) => !s)) return 'Every leg needs a hole to go in';
  if (socks.some((s) => used.has(s!.id))) return 'Something is already in one of those holes';
  const mine = keepoutWorld(p);
  if (mine && !socks[0]?.board && !clearOfHeaders(mine)) return 'It would bump into the DevKit’s headers';
  for (const o of parts) {
    if (o.id === skip) continue;
    const theirs = keepoutWorld(o);
    if (mine && theirs && rectsOverlap(mine, theirs)) return `It would bump into the ${called(o.type)}`;
    if (mine && legSockets(o).some((s) => s && inRect(mine, s.x, s.z))) return `It would sit on top of the ${called(o.type)}`;
    if (theirs && socks.some((s) => inRect(theirs, s!.x, s!.z))) return `Those holes are under the ${called(o.type)}`;
  }
  if (mine) {
    for (const w of wires) {
      if (w.id === skip) continue;
      for (const end of [w.a, w.b]) {
        const s = SOCKET_BY_ID.get(end);
        if (s && inRect(mine, s.x, s.z)) return 'A wire is in the way';
      }
    }
  }
  return null;
}

export const fits = (p: Pick<Part, 'type' | 'x' | 'z' | 'rot'>, skip?: string) => blocked(p, skip) === null;

/** the part whose body covers this hole, if any (wires can't go under parts) */
export function coveringPart(socketId: string) {
  const s = SOCKET_BY_ID.get(socketId);
  if (!s) return undefined;
  return get().parts.find((p) => {
    const k = keepoutWorld(p);
    return k && inRect(k, s.x, s.z) && !legSockets(p).some((l) => l?.id === socketId);
  });
}

// ---------------------------------------------------------------------------------- edits (undoable)

export const actions = {
  undo() {
    useStore.temporal.getState().undo();
    set({selection: null});
  },
  redo() {
    useStore.temporal.getState().redo();
    set({selection: null});
  },
  addPart(type: PartType, x: number, z: number, rot: number, props: PartProps) {
    const id = newId(type.slice(0, 3));
    set({parts: [...get().parts, {id, type, x, z, rot, props: {...PARTS[type].defaults, ...props}}]});
    set({selection: {kind: 'part', id}});
    import('./ui/Videos').then((m) => m.offerVideoFor(type));
    return id;
  },
  movePart(id: string, x: number, z: number, rot?: number) {
    set({parts: get().parts.map((p) => (p.id === id ? {...p, x, z, rot: rot ?? p.rot} : p))});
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
    const history = useStore.temporal.getState();
    if (!undoable) history.pause();
    set({parts});
    history.resume();
  },
  addWire(a: string, b: string, color: string) {
    const id = newId('w');
    set({wires: [...get().wires, {id, a, b, color}]});
    return id;
  },
  setWireColor(id: string, color: string) {
    set({wires: get().wires.map((w) => (w.id === id ? {...w, color} : w))});
  },
  remove(sel: Selection) {
    if (!sel) return;
    if (sel.kind === 'battery') set({battery: null});
    else if (sel.kind === 'part') set({parts: get().parts.filter((p) => p.id !== sel.id)});
    else if (sel.kind === 'board') {
      // the breadboard takes the parts plugged into it and the wires to it along
      const {parts, wires, boards} = get();
      const on = (id: string) => SOCKET_BY_ID.get(id)?.board === sel.id;
      const gone = parts.filter((p) => legSockets(p).some((s) => s?.board === sel.id));
      set({boards: boards.filter((b) => b.id !== sel.id), parts: parts.filter((p) => !gone.includes(p)), wires: wires.filter((w) => !on(w.a) && !on(w.b))});
      if (gone.length) toast(`Removed the breadboard and the ${gone.length === 1 ? 'part' : `${gone.length} parts`} on it`);
    } else set({wires: get().wires.filter((w) => w.id !== sel.id)});
    set({selection: null});
  },
  addBoard(size: BoardSize, x: number, z: number) {
    const id = newId('brd');
    set({boards: [...get().boards, {id, size, x, z}]});
    set({selection: {kind: 'board', id}});
    return id;
  },
  /** move a breadboard; the parts on it move with it (wires follow their holes) */
  moveBoard(id: string, x: number, z: number) {
    const {boards, parts} = get();
    const b = boards.find((q) => q.id === id);
    if (!b) return;
    const dx = x - b.x;
    const dz = z - b.z;
    set({
      boards: boards.map((q) => (q.id === id ? {...q, x, z} : q)),
      parts: parts.map((p) => (legSockets(p)[0]?.board === id ? {...p, x: p.x + dx, z: p.z + dz} : p)),
    });
  },
  /** an empty board and program */
  clearAll() {
    set({parts: [], wires: [], boards: [], battery: null, code: BLANK, projectName: 'My project', selection: null, errorLine: null, console: []});
  },
  loadExample(id: string) {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    set({parts: ex.parts, wires: ex.wires, boards: []});
    set({battery: null, code: ex.code, projectName: ex.title, selection: null, errorLine: null, console: []});
  },
  /** puts a saved circuit on the board; null: an empty one. False if it isn't a circuit. */
  loadCircuit(saved: unknown) {
    const {parts, wires, boards, battery} = (saved ?? {parts: [], wires: []}) as Partial<CircuitFile>;
    if (!Array.isArray(parts) || !Array.isArray(wires)) return false;
    const known = knownParts(parts);
    if (known.length < parts.length) toast(`Left out ${parts.length - known.length} part(s) this version doesn’t have`);
    set({parts: known, wires, boards: Array.isArray(boards) ? boards : [], battery: asBattery(battery), selection: null});
    useStore.temporal.getState().clear();
    return true;
  },
  plugBattery() {
    if (!get().battery) set({battery: {charge: 1, usb: true}});
    set({selection: {kind: 'battery', id: 'battery'}, placing: null, placingBoard: null, wiringFrom: null});
  },
  setBattery(b: Partial<Battery>) {
    const cur = get().battery;
    if (cur) set({battery: {...cur, ...b}});
  },
  setView(name: CameraView) {
    set({view: {name, nonce: get().view.nonce + 1}, diagram: false});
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
  notify.info(text);
}

/** wire colour picked automatically from what it connects, like a tidy student would */
export function autoColor(bus: string | undefined, n: number) {
  if (bus === 'GND' || bus === 'railT-' || bus === 'railB-') return '#1c1c1e';
  if (bus === '3V3' || bus === '5V' || bus === 'railT+' || bus === 'railB+') return '#ff3b30';
  return ['#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2', '#f2f2f7'][n % 6];
}
