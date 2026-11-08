// Glue between the store, the MicroPython worker, the circuit solver, sound and the 3D scene.
//
// The scene never re-renders React for simulation output: it reads `out` inside useFrame and
// asks for a frame with invalidate(). That keeps a blinking LED from touching the React tree.

import {invalidate} from '@react-three/fiber';
import {pixelColors, pixelCount} from '../circuit/parts';
import {boardRails, packVolts} from '../circuit/power';
import {solve, type PinState, type SolveResult} from '../circuit/solve';
import {actions, useStore} from '../store';
import {CTRL, STDIN_BYTES, makeShared, type FromWorker, type PinUpdate} from './protocol';

export const out = {
  leds: {} as Record<string, number>,
  rgb: {} as Record<string, [number, number, number]>,
  onboardLed: 0,
  servos: {} as Record<string, number | null>,
  buzzers: {} as Record<string, number>,
  oled: {fb: new Uint8Array(1024) as Uint8Array, on: false, invert: false, contrast: 255, version: 0},
  /** each NeoPixel part's colours, r g b 0..1 per pixel */
  pixels: {} as Record<string, Float32Array>,
  pixelsVersion: 0,
  powered: true,
  result: null as SolveResult | null,
  version: 0,
};

const shared = makeShared();
const pins: Record<number, PinState> = {};
let worker: Worker | null = null;
let spare: Worker | null = null;

const canIsolate = typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated;

function spawn() {
  const w = new Worker(new URL('./worker.ts', import.meta.url), {type: 'module'});
  return w;
}

/** keep one booted interpreter waiting so Run starts instantly */
export function prewarm() {
  if (spare || !canIsolate) return;
  spare = spawn();
}

// ---------------------------------------------------------------------------------- solving

let solveQueued = false;
export function resolve() {
  if (solveQueued) return;
  solveQueued = true;
  queueMicrotask(runSolve);
}

let lastWarnKey = '';
function runSolve() {
  solveQueued = false;
  const {parts, wires, pressed, battery} = useStore.getState();
  const rails = boardRails(battery);
  const r = solve({parts, wires, pins, pressed, rails});
  out.result = r;
  out.leds = r.leds;
  out.rgb = r.rgb;
  out.onboardLed = r.onboardLed;
  out.servos = r.servos;
  out.buzzers = r.buzzers;
  out.powered = rails.on && !r.shorted;
  out.version++;
  shared.view.volts.set(r.pinVolts);
  shared.view.echo.set(r.echoUs);
  shared.view.dht.set(r.dht);
  updatePixels(r);
  Atomics.add(shared.view.ctrl, CTRL.WAKE, 1);
  Atomics.notify(shared.view.ctrl, CTRL.WAKE);
  sound(r.buzzers);
  const key = r.warnings.map((w) => w.key).join('|');
  if (key !== lastWarnKey) {
    lastWarnKey = key;
    useStore.setState({warnings: r.warnings});
  }
  invalidate();
}

useStore.subscribe((s, p) => {
  if (s.battery !== p.battery && (s.run === 'running' || s.run === 'booting') && !boardRails(s.battery).on) {
    stop(true);
    noPower('■ The ESP32 browned out and stopped.');
  }
  if (s.parts !== p.parts || s.wires !== p.wires || s.pressed !== p.pressed || s.battery !== p.battery) resolve();
});

function noPower(line: string) {
  const b = useStore.getState().battery;
  const tip = b
    ? `The battery is flat (${packVolts(b).toFixed(1)} V). BAT needs about 6.6 V to make 5 V: charge it or plug USB back in.`
    : 'The board has no power. Plug in USB or a charged battery.';
  actions.print('err', line);
  actions.print('sys', `Obo’s tip: ${tip}`);
  useStore.setState({tip: {text: tip, mood: 'oops'}});
}

// ---------------------------------------------------------------------------------- NeoPixels

/** the last frame written to each GPIO, as the strip received it */
const pixelData = new Map<number, {data: Uint8Array; bpp: number}>();

function updatePixels(r: SolveResult) {
  const {parts} = useStore.getState();
  const next: Record<string, Float32Array> = {};
  for (const p of parts) {
    if (p.type !== 'neopixel') continue;
    const count = pixelCount(p.props);
    next[p.id] = new Float32Array(count * 3);
    if (!r.pixelsPowered.has(p.id)) continue;
    const net = r.netOf(`${p.id}:DIN`);
    for (const [pin, {data, bpp}] of pixelData) {
      if (r.netOf(`GPIO${pin}`) === net) next[p.id] = pixelColors(data, bpp, count);
    }
  }
  out.pixels = next;
  out.pixelsVersion++;
}

// ---------------------------------------------------------------------------------- serial input

const typed: string[] = [];
const encoder = new TextEncoder();

/** a line typed in the serial monitor; queued like a real serial buffer until input() takes it */
export function sendInput(line: string) {
  const s = useStore.getState().run;
  if (s !== 'running' && s !== 'booting') return;
  actions.print('out', line + '\n');
  typed.push(line);
  feedInput();
}

function feedInput() {
  const ctrl = shared.view.ctrl;
  if (!typed.length || Atomics.load(ctrl, CTRL.INPUT) !== 0) return;
  const bytes = encoder.encode(typed.shift()!).slice(0, STDIN_BYTES - 1);
  shared.view.stdin.set(bytes);
  Atomics.store(ctrl, CTRL.INPUT, bytes.length + 1);
  Atomics.add(ctrl, CTRL.WAKE, 1);
  Atomics.notify(ctrl, CTRL.WAKE);
}

function resetInput() {
  typed.length = 0;
  Atomics.store(shared.view.ctrl, CTRL.INPUT, 0);
  useStore.setState({awaitingInput: false});
}

// ---------------------------------------------------------------------------------- worker messages

function applyPins(updates: PinUpdate[]) {
  for (const u of updates) {
    const cur = pins[u.pin] ?? {mode: 'in', pull: null, level: 0, pwm: null};
    pins[u.pin] = {
      mode: u.mode ?? cur.mode,
      pull: u.pull !== undefined ? u.pull : cur.pull,
      level: u.level ?? cur.level,
      pwm: u.pwm !== undefined ? u.pwm : cur.pwm,
    };
  }
}

let firstLightCelebrated = false;
function onMessage(m: FromWorker) {
  switch (m.t) {
    case 'started':
      useStore.setState({run: 'running'});
      break;
    case 'stdout':
      actions.print('out', m.text);
      break;
    case 'pins':
      applyPins(m.updates);
      runSolve();
      Atomics.store(shared.view.ctrl, CTRL.ACK, m.seq);
      Atomics.notify(shared.view.ctrl, CTRL.ACK);
      if (!firstLightCelebrated && Object.values(out.leds).some((b) => b > 0.2)) {
        firstLightCelebrated = true;
        useStore.setState((s) => ({celebrate: s.celebrate + 1}));
      }
      break;
    case 'neopixel':
      pixelData.set(m.pin, {data: m.data, bpp: m.bpp});
      if (out.result) updatePixels(out.result);
      invalidate();
      break;
    case 'input':
      useStore.setState({awaitingInput: true});
      feedInput();
      break;
    case 'took':
      useStore.setState({awaitingInput: false});
      feedInput();
      break;
    case 'oled':
      out.oled = {fb: m.fb, on: m.on, invert: m.invert, contrast: m.contrast, version: out.oled.version + 1};
      invalidate();
      break;
    case 'done':
      useStore.setState({run: 'done', currentLine: null, awaitingInput: false});
      actions.print('sys', 'Program finished.');
      break;
    case 'error': {
      const tip = friendly(m.kind, m.text);
      useStore.setState({run: 'error', errorLine: m.line, currentLine: null, awaitingInput: false, tip: {text: tip, mood: 'oops'}});
      actions.print('err', m.text);
      actions.print('sys', `Obo’s tip: ${tip}`);
      break;
    }
  }
}

function friendly(kind: string, text: string): string {
  const t = hint(kind, text);
  return t[0].toUpperCase() + t.slice(1);
}

function hint(kind: string, text: string): string {
  if (kind === 'SyntaxError') return 'check the highlighted line for a missing colon, bracket or quote, and that indentation lines up.';
  if (kind === 'IndentationError') return 'lines inside a loop or if need the same indentation (4 spaces).';
  if (kind === 'NameError') return 'Python doesn’t know that name. Check the spelling and that you imported it.';
  if (kind === 'ValueError' && /input/.test(text)) return 'GPIO 34, 35, 36 and 39 are input-only. Use another pin for outputs.';
  if (kind === 'ValueError' && /invalid pin/i.test(text)) return 'that GPIO doesn’t exist on the DevKit. Look at the labels on the headers.';
  if (kind === 'OSError') return 'the OLED is on SDA = GPIO21 and SCL = GPIO22.';
  if (kind === 'AttributeError') {
    const name = /attribute '(\w+)'/.exec(text)?.[1];
    return `there’s no ${name ? `“${name}”` : 'such function'} on that object. Check the spelling, e.g. led.value(1).`;
  }
  if (kind === 'TypeError') return 'a function got the wrong kind of value. Read the last line of the error.';
  return 'read the last line of the error, then look at the highlighted line.';
}

// ---------------------------------------------------------------------------------- run / stop

let linePoll = 0;
export function run() {
  const st = useStore.getState();
  if (!canIsolate) {
    actions.print('err', 'This page must be served with cross-origin isolation (COOP/COEP headers) to run code. Use `npm run dev` or the provided vercel.json.');
    return;
  }
  stop(true);
  if (!boardRails(st.battery).on) {
    noPower('■ The ESP32 has no power, so the program can’t start.');
    return;
  }
  ensureAudio();
  useStore.setState({run: 'booting', errorLine: null, currentLine: null, console: [], tip: null});
  actions.print('sys', `▶ Running ${st.projectName}…`);
  worker = spare ?? spawn();
  spare = null;
  worker.onmessage = (e: MessageEvent<FromWorker>) => onMessage(e.data);
  worker.onerror = (e) => {
    actions.print('err', `Simulator error: ${e.message}`);
    useStore.setState({run: 'error'});
  };
  for (const k of Object.keys(pins)) delete pins[+k];
  Atomics.store(shared.view.ctrl, CTRL.ACK, 0);
  Atomics.store(shared.view.ctrl, CTRL.LINE, 0);
  runSolve();
  worker.postMessage({t: 'run', code: st.code, trace: true, buffers: shared.buffers});
  prewarm();
  pollLine();
}

export function stop(silent = false) {
  if (worker) {
    worker.terminate();
    worker = null;
    if (!silent) actions.print('sys', '■ Stopped.');
  }
  cancelAnimationFrame(linePoll);
  resetInput();
  pixelData.clear();
  for (const k of Object.keys(pins)) delete pins[+k];
  out.oled = {fb: new Uint8Array(1024), on: false, invert: false, contrast: 255, version: out.oled.version + 1};
  const s = useStore.getState();
  if (s.run === 'running' || s.run === 'booting') useStore.setState({run: 'idle', currentLine: null});
  runSolve();
}

function pollLine() {
  let last = 0;
  let lastSet = 0;
  const tick = (t: number) => {
    const s = useStore.getState().run;
    if (s !== 'running' && s !== 'booting') return;
    const line = Atomics.load(shared.view.ctrl, CTRL.LINE);
    if (line !== last && t - lastSet > 90) {
      last = line;
      lastSet = t;
      useStore.setState({currentLine: line || null});
    }
    linePoll = requestAnimationFrame(tick);
  };
  linePoll = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------------- sound

let audio: AudioContext | null = null;
let master: GainNode | null = null;
const voices = new Map<string, OscillatorNode>();
export const sound$ = {muted: false};

function ensureAudio() {
  if (audio) return;
  try {
    audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = 0.06;
    master.connect(audio.destination);
  } catch {
    audio = null;
  }
}

function sound(buzzers: Record<string, number>) {
  if (!audio || !master) return;
  const now = audio.currentTime;
  for (const [id, freq] of Object.entries(buzzers)) {
    let osc = voices.get(id);
    if (freq > 20 && !sound$.muted) {
      if (!osc) {
        osc = audio.createOscillator();
        osc.type = 'square';
        osc.connect(master);
        osc.start();
        voices.set(id, osc);
      }
      osc.frequency.setTargetAtTime(Math.min(freq, 12000), now, 0.004);
    } else if (osc) {
      osc.stop(now + 0.01);
      voices.delete(id);
    }
  }
  for (const [id, osc] of voices) {
    if (!(id in buzzers)) {
      osc.stop(now + 0.01);
      voices.delete(id);
    }
  }
}

/** short square-wave beep, e.g. the multimeter's continuity tone */
export function beep(freq = 2400, ms = 140) {
  if (sound$.muted) return;
  ensureAudio();
  if (!audio || !master) return;
  void audio.resume();
  const osc = audio.createOscillator();
  osc.type = 'square';
  osc.frequency.value = freq;
  osc.connect(master);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

export function setMuted(m: boolean) {
  sound$.muted = m;
  runSolve();
}

resolve();
