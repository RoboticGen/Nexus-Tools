/// <reference lib="webworker" />
// Runs one student program on MicroPython (WebAssembly). The page terminates this worker to
// stop a program, so nothing here has to cooperate with "stop".

import wasmUrl from '@micropython/micropython-webassembly-pyscript/micropython-settrace.wasm?url';
import {loadMicroPython} from '@micropython/micropython-webassembly-pyscript/micropython.mjs';

import {CTRL, viewShared, type FromWorker, type PinUpdate, type Shared, type ToWorker} from './protocol';
import runnerPy from './python/_runner.py?raw';
import asyncioPy from './python/asyncio.py?raw';
import bootPy from './python/boot.py?raw'; // the kit's own, from RoboticGen/obo-play-sdk
import dhtPy from './python/dht.py?raw';
import machinePy from './python/machine.py?raw';
import neopixelPy from './python/neopixel.py?raw';
import ssd1306Py from './python/ssd1306.py?raw';

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

// ---------------------------------------------------------------------------------- stdout

let outBuf = '';
let outTimer = 0;
const decoder = new TextDecoder();
const flushOut = () => {
  if (outBuf) post({t: 'stdout', text: outBuf});
  outBuf = '';
  outTimer = 0;
};
// unbuffered, so an input() prompt shows before the program waits
const write = (bytes: Uint8Array) => {
  outBuf += decoder.decode(bytes, {stream: true});
  if (outBuf.length > 8000) flushOut();
  else if (!outTimer) outTimer = self.setTimeout(flushOut, 40) as unknown as number;
};

const mpReady = loadMicroPython({url: wasmUrl, stdout: write, stderr: write, linebuffer: false, heapsize: 8 * 1024 * 1024}).then((mp) => {
  post({t: 'ready'});
  return mp;
});

// ---------------------------------------------------------------------------------- pins

type Local = {mode: 'in' | 'out' | 'od' | null; level: 0 | 1};
const pins: Local[] = Array.from({length: 40}, () => ({mode: null, level: 0}));
const pending = new Map<number, PinUpdate>();
let seq = 0;
let lastFlush = 0;
let sh: Shared;

function queue(u: PinUpdate) {
  pending.set(u.pin, {...pending.get(u.pin), ...u});
  const now = performance.now();
  if (now - lastFlush > 16) flushPins();
}

const pixelsOut = new Map<number, {data: Uint8Array; bpp: number}>();

function flushPins() {
  lastFlush = performance.now();
  flushOled();
  for (const [pin, {data, bpp}] of pixelsOut) post({t: 'neopixel', pin, data, bpp}, [data.buffer]);
  pixelsOut.clear();
  if (!pending.size) return;
  seq++;
  post({t: 'pins', seq, updates: [...pending.values()]});
  pending.clear();
}

/** make sure the page has solved our latest outputs before we read an input */
function settle() {
  flushPins();
  const deadline = performance.now() + 250;
  while (Atomics.load(sh.ctrl, CTRL.ACK) < seq) {
    const left = deadline - performance.now();
    if (left <= 0) break;
    Atomics.wait(sh.ctrl, CTRL.ACK, Atomics.load(sh.ctrl, CTRL.ACK), left);
  }
}

const sleepFor = (ms: number) => {
  const w = Atomics.load(sh.ctrl, CTRL.WAKE);
  return Atomics.wait(sh.ctrl, CTRL.WAKE, w, Math.max(0, ms)) === 'ok';
};

// ---------------------------------------------------------------------------------- SSD1306 at 0x3C

const ARGS: Record<number, number> = {0x81: 1, 0x20: 1, 0x21: 2, 0x22: 2, 0xa8: 1, 0xd3: 1, 0xda: 1, 0xd5: 1, 0xd9: 1, 0xdb: 1, 0x8d: 1};
const oled = {
  gram: new Uint8Array(1024),
  on: false,
  invert: false,
  contrast: 255,
  segRemap: false,
  comFlip: false,
  col: 0,
  page: 0,
  c0: 0,
  c1: 127,
  p0: 0,
  p1: 7,
  cmd: -1,
  args: [] as number[],
  dirty: false,
  lastPost: 0,
};

function oledCommand(b: number) {
  if (oled.cmd >= 0) {
    oled.args.push(b);
    if (oled.args.length < ARGS[oled.cmd]) return;
    const [a0, a1] = oled.args;
    if (oled.cmd === 0x81) oled.contrast = a0;
    if (oled.cmd === 0x21) [oled.c0, oled.c1, oled.col] = [a0 & 127, a1 & 127, a0 & 127];
    if (oled.cmd === 0x22) [oled.p0, oled.p1, oled.page] = [a0 & 7, a1 & 7, a0 & 7];
    oled.cmd = -1;
    oled.args = [];
    oled.dirty = true;
    return;
  }
  if (ARGS[b]) {
    oled.cmd = b;
    return;
  }
  if (b === 0xae || b === 0xaf) oled.on = b === 0xaf;
  else if (b === 0xa6 || b === 0xa7) oled.invert = b === 0xa7;
  else if (b === 0xa0 || b === 0xa1) oled.segRemap = b === 0xa1;
  else if (b === 0xc0 || b === 0xc8) oled.comFlip = b === 0xc8;
  oled.dirty = true;
}

function oledData(b: number) {
  oled.gram[oled.page * 128 + oled.col] = b;
  if (++oled.col > oled.c1) {
    oled.col = oled.c0;
    if (++oled.page > oled.p1) oled.page = oled.p0;
  }
  oled.dirty = true;
}

function oledWrite(hex: string) {
  const n = hex.length / 2;
  const ctl = parseInt(hex.slice(0, 2), 16);
  const data = (ctl & 0x40) !== 0;
  for (let i = 1; i < n; i++) {
    const b = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (data) oledData(b);
    else oledCommand(b);
  }
  if (performance.now() - oled.lastPost > 30) flushOled();
}

function flushOled() {
  if (!oled.dirty) return;
  oled.dirty = false;
  oled.lastPost = performance.now();
  // un-mirror so the page always gets the picture the student meant
  const fb = new Uint8Array(1024);
  for (let p = 0; p < 8; p++) {
    for (let c = 0; c < 128; c++) {
      let b = oled.gram[p * 128 + c];
      const cc = oled.segRemap ? c : 127 - c;
      let pp = p;
      if (!oled.comFlip) {
        pp = 7 - p;
        let r = 0;
        for (let k = 0; k < 8; k++) if (b & (1 << k)) r |= 1 << (7 - k);
        b = r;
      }
      fb[pp * 128 + cc] = b;
    }
  }
  post({t: 'oled', fb, on: oled.on, invert: oled.invert, contrast: oled.contrast}, [fb.buffer]);
}

// ---------------------------------------------------------------------------------- the js.obo API

const FULL_SCALE = [1.0, 1.34, 2.0, 3.3];
let asked = false;

const obo = {
  pinMode(pin: number, mode: 'in' | 'out' | 'od', pull: string) {
    pins[pin].mode = mode;
    queue({pin, mode, pull: pull === 'up' || pull === 'down' ? pull : null, pwm: null, level: pins[pin].level});
  },
  write(pin: number, v: number) {
    const level = (v ? 1 : 0) as 0 | 1;
    if (pins[pin].mode === null) pins[pin].mode = 'in';
    pins[pin].level = level;
    queue({pin, level, pwm: null});
  },
  read(pin: number) {
    const p = pins[pin];
    if (p.mode === 'out') return p.level;
    settle();
    return sh.volts[pin] > 1.65 ? 1 : 0;
  },
  volts(pin: number) {
    settle();
    return sh.volts[pin];
  },
  adc(pin: number, atten: number) {
    settle();
    const v = sh.volts[pin];
    return Math.round(Math.min(1, Math.max(0, v / (FULL_SCALE[atten] ?? 3.3))) * 4095);
  },
  pwm(pin: number, freq: number, duty: number) {
    pins[pin].mode = 'out';
    queue({pin, mode: 'out', pwm: {freq, duty}});
  },
  pwmOff(pin: number) {
    queue({pin, pwm: null});
  },
  pulse(pin: number, level: number, timeout: number) {
    settle();
    const us = sh.echo[pin];
    if (level === 1 && us > 0) {
      if (us > timeout) {
        sleepFor(timeout / 1000);
        return -1;
      }
      sleepFor(us / 1000);
      return Math.round(us + (Math.random() - 0.5) * 20);
    }
    sleepFor(timeout / 1000);
    return -2;
  },
  sleep(ms: number) {
    flushPins();
    flushOut();
    return sleepFor(ms) ? 1 : 0;
  },
  neopixel(pin: number, hex: string, bpp: number) {
    const data = new Uint8Array(hex.length / 2);
    for (let i = 0; i < data.length; i++) data[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    pixelsOut.set(pin, {data, bpp});
    if (performance.now() - lastFlush > 16) flushPins();
  },
  dht(pin: number) {
    settle();
    const t = sh.dht[pin * 2];
    const h = sh.dht[pin * 2 + 1];
    return Number.isNaN(t) ? '' : `${t},${h}`;
  },
  i2c(_addr: number, hex: string) {
    oledWrite(hex);
    return 1;
  },
  watch(_pin: number) {},
  readline(): string | null {
    const n = Atomics.load(sh.ctrl, CTRL.INPUT);
    if (!n) {
      if (!asked) {
        flushOut();
        post({t: 'input'});
        asked = true;
      }
      return null;
    }
    const text = decoder.decode(sh.stdin.slice(0, n - 1));
    Atomics.store(sh.ctrl, CTRL.INPUT, 0);
    asked = false;
    post({t: 'took'});
    return text;
  },
  /** called for every line of main.py; returns 1 when the debugger wants to stop here */
  line(n: number) {
    Atomics.store(sh.ctrl, CTRL.LINE, n);
    return Atomics.load(sh.ctrl, CTRL.MODE) !== 0 || sh.breaks[n] === 1 ? 1 : 0;
  },
  /** block on a breakpoint / step until the page says continue */
  paused(n: number, vars: string) {
    flushPins();
    flushOut();
    const pairs = vars
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split('\t') as [string, string]);
    post({t: 'paused', line: n, vars: pairs});
    const r = Atomics.load(sh.ctrl, CTRL.RESUME);
    while (Atomics.load(sh.ctrl, CTRL.RESUME) === r) Atomics.wait(sh.ctrl, CTRL.RESUME, r, 1000);
    post({t: 'resumed'});
  },
  tracing() {
    return Atomics.load(sh.ctrl, CTRL.TRACE) === 1;
  },
};
(self as unknown as {obo: typeof obo}).obo = obo;

// ---------------------------------------------------------------------------------- run

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.t !== 'run') return;
  sh = viewShared(msg.buffers);
  Atomics.store(sh.ctrl, CTRL.TRACE, msg.trace ? 1 : 0);
  const mp = await mpReady;
  mp.FS.mkdirTree('/lib');
  mp.FS.writeFile('/lib/machine.py', machinePy);
  mp.FS.writeFile('/lib/ssd1306.py', ssd1306Py);
  mp.FS.writeFile('/lib/_runner.py', runnerPy);
  mp.FS.writeFile('/lib/asyncio.py', asyncioPy);
  mp.FS.writeFile('/lib/neopixel.py', neopixelPy);
  mp.FS.writeFile('/lib/dht.py', dhtPy);
  mp.FS.writeFile('/lib/uasyncio.py', 'from asyncio import *\n');
  mp.FS.writeFile('/boot.py', bootPy);
  mp.FS.writeFile('/main.py', msg.code);
  post({t: 'started'});
  try {
    mp.runPython('import sys\nsys.path.insert(0, "/lib")\nimport _runner\n_runner._boot()');
    flushPins();
    post({t: 'booted'});
    mp.runPython('_runner._run()');
    flushPins();
    flushOut();
    post({t: 'done'});
  } catch (err) {
    flushPins();
    flushOut();
    const text = String((err as Error)?.message ?? err);
    const lines = [...text.matchAll(/File "main\.py", line (\d+)/g)];
    const last = text.trim().split('\n').pop() ?? '';
    const kind = /^(\w+)/.exec(last)?.[1] ?? 'Error';
    if (kind === 'SystemExit') post({t: 'done'});
    else post({t: 'error', text: cleanTraceback(text), line: lines.length ? +lines[lines.length - 1][1] : null, kind});
  }
};

/** drop the simulator's own frames so students only see their code */
function cleanTraceback(text: string) {
  return text
    .split('\n')
    .filter((l) => !/File "(\/lib\/|<stdin>)/.test(l))
    .join('\n')
    .trim();
}
